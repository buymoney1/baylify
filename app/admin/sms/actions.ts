"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getSmsConfig, saveSmsConfig, smsIsUsable } from "@/lib/sms-config";
import { smsirCredit, smsirLines, smsirSendBulk } from "@/lib/smsir";
import { normalizePhone } from "@/lib/format";

/** Persist the admin-editable SMS.ir settings. */
export async function saveSmsSettings(formData: FormData): Promise<void> {
  await requireAdmin();

  const enabled = formData.get("enabled") != null;
  const apiKey = String(formData.get("apiKey") ?? "").trim();
  const clearApiKey = formData.get("clearApiKey") != null;
  const senderLine = String(formData.get("senderLine") ?? "").trim();
  const defaultPatternId = String(formData.get("defaultPatternId") ?? "").trim();
  const signature = String(formData.get("signature") ?? "").trim();

  await saveSmsConfig({
    enabled,
    apiKey: apiKey || undefined,
    clearApiKey,
    senderLine,
    defaultPatternId,
    signature,
  });

  revalidatePath("/admin/sms");
  redirect("/admin/sms?saved=1");
}

export type ConnResult = { ok: boolean; message: string } | null;

/** Test the SMS.ir connection by fetching account credit + sender lines. */
export async function testSmsConnection(): Promise<ConnResult> {
  await requireAdmin();
  const cfg = await getSmsConfig();
  if (!smsIsUsable(cfg)) {
    return {
      ok: false,
      message: cfg.enabled
        ? "سیستم پیامکی فعال است اما کلید API تنظیم نشده است."
        : "سیستم پیامکی غیرفعال است. ابتدا آن را فعال کنید.",
    };
  }

  const [credit, lines] = await Promise.all([smsirCredit(cfg), smsirLines(cfg)]);
  if (!credit.ok) return { ok: false, message: credit.error };

  const creditToman = Math.round(credit.credit / 10);
  const lineInfo = lines.ok && lines.lines.length
    ? ` · خطوط: ${lines.lines.map((l) => l.lineNumber).join("، ")}`
    : "";
  return {
    ok: true,
    message: `اتصال موفق بود. اعتبار: ${creditToman.toLocaleString("fa-IR")} تومان${lineInfo}`,
  };
}

export type SendResult = { ok: boolean; message: string } | null;

/** Send a one-off test SMS to a chosen number from the configured line. */
export async function sendTestSms(
  _prev: SendResult,
  formData: FormData,
): Promise<SendResult> {
  await requireAdmin();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  if (!/^09\d{9}$/.test(phone)) {
    return { ok: false, message: "شماره موبایل معتبر وارد کنید." };
  }

  const cfg = await getSmsConfig();
  if (!smsIsUsable(cfg)) {
    return { ok: false, message: "سرویس پیامک فعال یا پیکربندی نشده است." };
  }

  const text =
    String(formData.get("text") ?? "").trim() ||
    "این پیامک آزمایشی از پنل مدیریت ورزام است.";

  const res = await smsirSendBulk(cfg, { mobile: phone, messageText: text });
  if (!res.ok) {
    return { ok: false, message: res.error };
  }

  // Record the test in history so operators can trace it.
  await prisma.smsMessage
    .create({
      data: {
        phone,
        eventKey: "admin.test",
        templateTitle: "پیامک آزمایشی",
        provider: "smsir",
        status: "SENT",
        providerMessageId: res.messageId ?? null,
        messageBody: text,
        sentAt: new Date(),
        dedupeKey: `admin.test:${phone}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      },
    })
    .catch(() => undefined);

  revalidatePath("/admin/sms");
  return { ok: true, message: `پیامک آزمایشی ارسال شد${res.messageId ? ` (شناسه ${res.messageId})` : ""}.` };
}

/** Update a template's pattern code, body text, and enable flag. */
export async function updateSmsTemplate(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/admin/sms?tpl=invalid");

  const patternCode = String(formData.get("patternCode") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const isActive = formData.get("isActive") != null;

  await prisma.smsTemplate
    .update({
      where: { id },
      data: {
        patternCode: patternCode || null,
        body: body || "",
        isActive,
      },
    })
    .catch(() => undefined);

  revalidatePath("/admin/sms");
  redirect("/admin/sms?tpl=saved");
}

/** Quick per-event enable/disable toggle. */
export async function toggleSmsTemplate(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const tpl = await prisma.smsTemplate.findUnique({ where: { id }, select: { isActive: true } });
  if (!tpl) return;
  await prisma.smsTemplate.update({ where: { id }, data: { isActive: !tpl.isActive } });
  revalidatePath("/admin/sms");
}
