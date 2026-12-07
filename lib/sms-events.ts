import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getSmsConfig, smsIsUsable, type SmsConfig } from "@/lib/sms-config";
import { smsirSendBulk, smsirSendVerify } from "@/lib/smsir";
import { normalizePhone } from "@/lib/format";
import { randomToken } from "@/lib/security";

/**
 * Central SMS event catalog + delivery engine.
 *
 * Every meaningful site event routes through `sendEventSms`. It:
 *   • looks up the (admin-editable) template for the event,
 *   • respects the per-event enable flag and the global SMS toggle,
 *   • renders `{{variable}}` placeholders,
 *   • delivers via SMS.ir (pattern/verify when a template id is set, otherwise
 *     plain-text bulk from the configured line),
 *   • writes an auditable history row and de-duplicates using the unique
 *     `dedupeKey` so re-running an event can never send twice.
 *
 * When SMS is disabled or not configured, nothing is sent to the provider —
 * the attempt is recorded as SKIPPED instead.
 */

export type SmsEventDef = {
  key: string;
  title: string;
  description: string;
  variables: string[];
  body: string;
};

export const SMS_EVENT_DEFS: SmsEventDef[] = [
  {
    key: "auth.otp",
    title: "کد ورود / تأیید شماره",
    description: "کد یک‌بارمصرف ورود یا بازیابی رمز عبور",
    // SMS.ir pattern 197174 exposes the placeholder as `#CODE#`.
    variables: ["CODE"],
    body: "کد ورود شما به ورزام: {{code}}\nاین کد را در اختیار دیگران قرار ندهید.",
  },
  {
    key: "auth.welcome",
    title: "ثبت‌نام موفق",
    description: "پس از ساخت حساب کاربری جدید",
    variables: ["name"],
    body: "{{name}} عزیز، به ورزام خوش آمدی! مسیر تمرینت از همین‌جا شروع می‌شود.",
  },
  {
    key: "auth.phone_verified",
    title: "تأیید شماره موبایل",
    description: "پس از تأیید موفق شماره موبایل",
    variables: [],
    body: "شماره موبایل شما با موفقیت تأیید شد.",
  },
  {
    key: "auth.password_changed",
    title: "تغییر رمز عبور",
    description: "اطلاع‌رسانی تغییر رمز حساب کاربری",
    variables: [],
    body: "رمز عبور حساب شما تغییر کرد. اگر این کار را انجام نداده‌اید با پشتیبانی تماس بگیرید.",
  },
  {
    key: "partner.application_submitted",
    title: "ثبت درخواست همکاری",
    description: "پس از ثبت درخواست همکاری توسط کاربر",
    variables: ["name"],
    body: "{{name}} عزیز، درخواست همکاری شما ثبت شد و در حال بررسی است. نتیجه اطلاع داده می‌شود.",
  },
  {
    key: "partner.contract_signed",
    title: "امضای قرارداد",
    description: "پس از امضای موفق قرارداد همکاری",
    variables: ["name"],
    body: "{{name}} عزیز، قرارداد همکاری شما با موفقیت امضا شد و در انتظار تأیید مدیریت است.",
  },
  {
    key: "partner.application_approved",
    title: "تأیید درخواست همکاری",
    description: "پس از تأیید درخواست توسط مدیریت",
    variables: ["name"],
    body: "{{name}} عزیز، درخواست همکاری شما تأیید شد. برای امضای قرارداد وارد پنل همکاری شوید.",
  },
  {
    key: "partner.application_rejected",
    title: "رد درخواست همکاری",
    description: "پس از رد درخواست توسط مدیریت",
    variables: ["name", "reason"],
    body: "{{name}} عزیز، درخواست همکاری شما تأیید نشد. {{reason}}",
  },
  {
    key: "partner.needs_correction",
    title: "نیاز به اصلاح درخواست",
    description: "وقتی مدیریت اصلاح اطلاعات درخواست را می‌خواهد",
    variables: ["name", "reason"],
    body: "{{name}} عزیز، درخواست همکاری شما نیاز به اصلاح دارد. {{reason}}",
  },
  {
    key: "payment.success",
    title: "پرداخت موفق",
    description: "پس از پرداخت موفق",
    variables: ["name", "amount"],
    body: "{{name}} عزیز، پرداخت شما به مبلغ {{amount}} تومان با موفقیت انجام شد.",
  },
  {
    key: "payment.failed",
    title: "پرداخت ناموفق",
    description: "پس از پرداخت ناموفق",
    variables: ["name", "amount"],
    body: "{{name}} عزیز، پرداخت شما به مبلغ {{amount}} تومان ناموفق بود. در صورت کسر وجه، تا ۷۲ ساعت بازگشت داده می‌شود.",
  },
  {
    key: "subscription.activated",
    title: "فعال‌سازی اشتراک",
    description: "پس از فعال‌سازی اشتراک کاربر",
    variables: ["name", "plan"],
    body: "{{name}} عزیز، اشتراک «{{plan}}» برای شما فعال شد. حالا برنامه کامل در دسترس توست.",
  },
  {
    key: "subscription.renewed",
    title: "تمدید اشتراک",
    description: "پس از تمدید اشتراک موجود",
    variables: ["name", "plan"],
    body: "{{name}} عزیز، اشتراک «{{plan}}» شما با موفقیت تمدید شد.",
  },
];

const EVENT_KEYS = new Set(SMS_EVENT_DEFS.map((e) => e.key));

/** Ensure a template row exists for every known event (never overwrites edits). */
export async function ensureSmsTemplates(): Promise<void> {
  const existing = await prisma.smsTemplate.findMany({ select: { eventKey: true } });
  const have = new Set(existing.map((e) => e.eventKey));
  const missing = SMS_EVENT_DEFS.filter((d) => !have.has(d.key));
  if (!missing.length) return;
  await Promise.all(
    missing.map((d) =>
      prisma.smsTemplate
        .create({
          data: {
            eventKey: d.key,
            title: d.title,
            description: d.description,
            body: d.body,
            variables: d.variables,
            patternCode: null,
            isActive: true,
          },
        })
        // Ignore a concurrent seed inserting the same key.
        .catch(() => undefined),
    ),
  );
}

/** Case-insensitive variable lookup (`CODE`, `code` and `Code` are equal). */
function lookupVar(vars: Record<string, string>, name: string): string {
  if (name in vars) return vars[name];
  const lower = name.toLowerCase();
  if (lower in vars) return vars[lower];
  const upper = name.toUpperCase();
  if (upper in vars) return vars[upper];
  return "";
}

function renderBody(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, name: string) => lookupVar(vars, name));
}

function envValue(name: string): string {
  return (process.env[name] ?? "").trim();
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && (error as { code?: string }).code === "P2002",
  );
}

export type SendEventInput = {
  eventKey: string;
  phone: string;
  userId?: string | null;
  variables?: Record<string, string>;
  /** Deterministic key that makes re-running the same event idempotent. */
  dedupeKey?: string;
  /** Set false for one-off messages that must never be de-duplicated (OTP). */
  dedupe?: boolean;
};

export type SendEventResult =
  | { ok: true; skipped: boolean; messageId?: string }
  | { ok: false; error: string };

export async function sendEventSms(input: SendEventInput): Promise<SendEventResult> {
  const phone = normalizePhone(input.phone);
  if (!/^09\d{9}$/.test(phone)) {
    return { ok: false, error: "شماره موبایل گیرنده معتبر نیست." };
  }

  const vars = input.variables ?? {};
  const dedupe = input.dedupe !== false;
  const dedupeKey = dedupe
    ? input.dedupeKey ?? `${input.eventKey}:${phone}`
    : `once:${input.eventKey}:${phone}:${randomToken(8)}`;

  // Resolve the template (seed defaults on first use).
  let template = await prisma.smsTemplate.findUnique({ where: { eventKey: input.eventKey } });
  if (!template) {
    await ensureSmsTemplates();
    template = await prisma.smsTemplate.findUnique({ where: { eventKey: input.eventKey } });
  }
  if (!template) {
    return { ok: false, error: "قالب پیامک برای این رویداد یافت نشد." };
  }

  const messageBody = renderBody(template.body, vars);

  // OTPs may be configured purely from the environment, without an admin row.
  const patternCode =
    template.patternCode ||
    (input.eventKey === "auth.otp" ? envValue("SMSIR_OTP_TEMPLATE_ID") : "") ||
    null;

  // Reserve the dedupe key first so concurrent duplicates are rejected by the
  // unique index. The row starts as SKIPPED and is updated after delivery.
  let rowId: string;
  try {
    const row = await prisma.smsMessage.create({
      data: {
        userId: input.userId ?? null,
        phone,
        eventKey: input.eventKey,
        templateTitle: template.title,
        patternCode: patternCode ?? null,
        provider: "smsir",
        status: "SKIPPED",
        error: "در حال ارسال",
        messageBody,
        variables: vars as Prisma.InputJsonValue,
        dedupeKey,
      },
      select: { id: true },
    });
    rowId = row.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: true, skipped: true };
    }
    console.error("sendEventSms create failed", error);
    return { ok: false, error: "ثبت سابقه پیامک ناموفق بود." };
  }

  // Per-event off switch.
  if (!template.isActive) {
    await prisma.smsMessage.update({
      where: { id: rowId },
      data: { status: "SKIPPED", error: "این رویداد پیامکی غیرفعال است." },
    });
    return { ok: true, skipped: true };
  }

  const cfg = await getSmsConfig();
  if (!smsIsUsable(cfg)) {
    await prisma.smsMessage.update({
      where: { id: rowId },
      data: { status: "SKIPPED", error: "سرویس پیامک غیرفعال یا پیکربندی‌نشده است." },
    });
    return { ok: true, skipped: true };
  }

  const result = await deliver(
    cfg,
    patternCode,
    template.variables,
    vars,
    phone,
    messageBody,
    input.eventKey,
  );
  if (result.ok) {
    await prisma.smsMessage.update({
      where: { id: rowId },
      data: {
        status: "SENT",
        providerMessageId: result.messageId ?? null,
        sentAt: new Date(),
        error: null,
      },
    });
    return { ok: true, skipped: false, messageId: result.messageId };
  }

  await prisma.smsMessage.update({
    where: { id: rowId },
    data: { status: "FAILED", error: result.error },
  });
  return { ok: false, error: result.error };
}

/** Low-level delivery: prefer pattern/verify, else plain-text bulk. */
async function deliver(
  cfg: SmsConfig,
  patternCode: string | null,
  templateVars: string[],
  vars: Record<string, string>,
  phone: string,
  messageBody: string,
  eventKey?: string,
): Promise<{ ok: true; messageId?: string } | { ok: false; error: string }> {
  const templateId = Number(patternCode || cfg.defaultPatternId || 0);
  if (templateId > 0) {
    const otpParamName = envValue("SMSIR_OTP_PARAM_NAME");
    const parameters = templateVars.map((name) => {
      const paramName =
        eventKey === "auth.otp" && name.toLowerCase() === "code" && otpParamName
          ? otpParamName
          : name;
      return { name: paramName, value: lookupVar(vars, name) };
    });
    const res = await smsirSendVerify(cfg, { mobile: phone, templateId, parameters });
    if (res.ok) return { ok: true, messageId: res.messageId };
    // Pattern failed (bad template id, etc.) — fall back to plain text if possible.
    if (cfg.senderLine) {
      const fallback = await smsirSendBulk(cfg, {
        mobile: phone,
        messageText: withSignature(messageBody, cfg.signature),
      });
      if (fallback.ok) return { ok: true, messageId: fallback.messageId };
      return { ok: false, error: fallback.error };
    }
    return { ok: false, error: res.error };
  }

  if (!cfg.senderLine) {
    return { ok: false, error: "نه شناسه الگو و نه شماره فرستنده تنظیم نشده است." };
  }
  const res = await smsirSendBulk(cfg, {
    mobile: phone,
    messageText: withSignature(messageBody, cfg.signature),
  });
  return res.ok ? { ok: true, messageId: res.messageId } : { ok: false, error: res.error };
}

function withSignature(body: string, signature: string): string {
  if (!signature) return body;
  return `${body}\n${signature}`;
}

/** True when this event key is a defined catalog event. */
export function isKnownSmsEvent(key: string): boolean {
  return EVENT_KEYS.has(key);
}
