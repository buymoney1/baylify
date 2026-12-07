import type { SmsConfig } from "@/lib/sms-config";

/**
 * SMS.ir client — https://sms.ir / https://api.sms.ir
 *
 * Auth: `x-api-key` header. Every response has `{ status: 1, message, data }`
 * where `status === 1` means success.
 *
 *   • pattern/verify → POST /v1/send/verify  { mobile, templateId, parameters:[{name,value}] }
 *   • plain text     → POST /v1/send/bulk    { lineNumber, messageText, mobiles:[...] }
 *   • credit         → GET  /v1/credit
 *   • lines          → GET  /v1/line
 */

const SMSIR_BASE = "https://api.sms.ir/v1";

export type SmsirSendResult =
  | { ok: true; messageId?: string }
  | { ok: false; error: string };

export type SmsirApiResponse<T> = {
  status?: number;
  message?: string;
  data?: T;
};

async function call<T>(
  cfg: SmsConfig,
  path: string,
  init: RequestInit,
): Promise<{ ok: true; body: SmsirApiResponse<T> } | { ok: false; error: string }> {
  if (!cfg.apiKey) return { ok: false, error: "کلید API پیامک تنظیم نشده است." };
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const res = await fetch(`${SMSIR_BASE}${path}`, {
      ...init,
      headers: {
        "x-api-key": cfg.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
      cache: "no-store",
    }).finally(() => clearTimeout(timeout));

    const json = (await res.json().catch(() => null)) as SmsirApiResponse<T> | null;
    if (!json) return { ok: false, error: "پاسخ نامعتبر از سرویس پیامک." };
    if (json.status === 1) return { ok: true, body: json };
    return { ok: false, error: json.message || `خطای سرویس پیامک (کد ${json.status ?? "?"}).` };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, error: "زمان پاسخ سرویس پیامک به پایان رسید." };
    }
    return { ok: false, error: "ارتباط با سرویس پیامک برقرار نشد." };
  }
}

/** Send using a pattern (verify) template. */
export async function smsirSendVerify(
  cfg: SmsConfig,
  input: { mobile: string; templateId: number; parameters: { name: string; value: string }[] },
): Promise<SmsirSendResult> {
  const res = await call<{ messageId?: number; cost?: number }>(cfg, "/send/verify", {
    method: "POST",
    body: JSON.stringify({
      mobile: input.mobile,
      templateId: input.templateId,
      parameters: input.parameters,
    }),
  });
  if (!res.ok) return res;
  const id = res.body.data?.messageId;
  return { ok: true, messageId: id != null ? String(id) : undefined };
}

/** Send a plain-text (bulk) message from the configured line. */
export async function smsirSendBulk(
  cfg: SmsConfig,
  input: { mobile: string; messageText: string },
): Promise<SmsirSendResult> {
  if (!cfg.senderLine) return { ok: false, error: "شماره فرستنده تنظیم نشده است." };
  const res = await call<{ messageIds?: number[]; cost?: number }>(cfg, "/send/bulk", {
    method: "POST",
    body: JSON.stringify({
      lineNumber: cfg.senderLine,
      messageText: input.messageText,
      mobiles: [input.mobile],
    }),
  });
  if (!res.ok) return res;
  const id = res.body.data?.messageIds?.[0];
  return { ok: true, messageId: id != null ? String(id) : undefined };
}

/** Account credit (Rial). Used by the admin "test connection". */
export async function smsirCredit(
  cfg: SmsConfig,
): Promise<{ ok: true; credit: number } | { ok: false; error: string }> {
  const res = await call<number>(cfg, "/credit", { method: "GET" });
  if (!res.ok) return res;
  const credit = typeof res.body.data === "number" ? res.body.data : Number(res.body.data ?? 0);
  return { ok: true, credit: Number.isFinite(credit) ? credit : 0 };
}

/** Available sender lines. Used by the admin "test connection". */
export async function smsirLines(
  cfg: SmsConfig,
): Promise<{ ok: true; lines: { lineNumber: string; title?: string }[] } | { ok: false; error: string }> {
  const res = await call<{ lineNumber?: number | string; title?: string }[]>(cfg, "/line", {
    method: "GET",
  });
  if (!res.ok) return res;
  const lines = (res.body.data ?? []).map((l) => ({
    lineNumber: String(l.lineNumber ?? ""),
    title: l.title,
  }));
  return { ok: true, lines };
}
