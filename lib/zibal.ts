import { ZIBAL_TEST_MERCHANT, type ZibalConfig } from "@/lib/payment-config";

/**
 * Thin Zibal client — https://docs.zibal.ir
 *
 * Flow:
 *   1. `request`  → POST /v1/request  { merchant, amount (Rial), callbackUrl, ... } → { result: 100, trackId }
 *   2. redirect the user to `https://gateway.zibal.ir/start/{trackId}`
 *   3. Zibal redirects back to callbackUrl with `trackId`, `success`, `status`, `orderId`
 *   4. `verify`   → POST /v1/verify   { merchant, trackId } → { result: 100|201, amount, refNumber, ... }
 *
 * Result codes: 100 (success), 201 (already verified on verify), anything else
 * is an error. Amounts are sent to Zibal in Rial.
 *
 * Test mode uses Zibal's public test merchant ("zibal") instead of a real one.
 */

const GATEWAY_BASE = "https://gateway.zibal.ir";

export type ZibalResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: number };

/** Convert our stored amount (Toman) into the unit Zibal expects (Rial). */
export function toGatewayAmount(amount: number, currency: "toman" | "rial"): number {
  const rounded = Math.max(0, Math.round(amount));
  return currency === "toman" ? rounded * 10 : rounded;
}

function resolveMerchant(cfg: ZibalConfig): string {
  return cfg.mode === "test" ? ZIBAL_TEST_MERCHANT : cfg.merchant;
}

async function postJson<T>(url: string, body: unknown): Promise<ZibalResult<T>> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    }).finally(() => clearTimeout(timeout));

    const json = (await res.json().catch(() => null)) as
      | (T & { result?: number; message?: string })
      | null;
    if (!json) return { ok: false, error: "پاسخ نامعتبر از درگاه پرداخت." };
    const code = typeof json.result === "number" ? json.result : undefined;
    if (code === 100 || code === 201) {
      return { ok: true, data: json as T };
    }
    return {
      ok: false,
      code,
      error: zibalErrorMessage(code) ?? json.message ?? "خطا در ارتباط با درگاه پرداخت.",
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, error: "زمان پاسخ درگاه پرداخت به پایان رسید." };
    }
    return { ok: false, error: "ارتباط با درگاه پرداخت برقرار نشد." };
  }
}

export type ZibalRequestInput = {
  amountToman: number;
  callbackUrl: string;
  orderId: string;
  description?: string;
  mobile?: string;
};

export type ZibalRequestData = { trackId: number | string; result: number };

export async function zibalRequest(
  cfg: ZibalConfig,
  input: ZibalRequestInput,
): Promise<ZibalResult<{ trackId: string; startUrl: string; raw: ZibalRequestData }>> {
  const merchant = resolveMerchant(cfg);
  if (!merchant) {
    return { ok: false, error: "کد پذیرنده (merchant) زیبال تنظیم نشده است." };
  }
  const res = await postJson<ZibalRequestData>(`${GATEWAY_BASE}/v1/request`, {
    merchant,
    amount: toGatewayAmount(input.amountToman, cfg.currency),
    callbackUrl: input.callbackUrl,
    orderId: input.orderId,
    description: input.description ?? cfg.description ?? "پرداخت",
    ...(input.mobile ? { mobile: input.mobile } : {}),
  });
  if (!res.ok) return res;
  const trackId = String(res.data.trackId ?? "");
  if (!trackId) return { ok: false, error: "شناسه تراکنش از درگاه دریافت نشد." };
  return {
    ok: true,
    data: {
      trackId,
      startUrl: `${GATEWAY_BASE}/start/${encodeURIComponent(trackId)}`,
      raw: res.data,
    },
  };
}

export type ZibalVerifyData = {
  amount?: number;
  cardNumber?: string;
  refNumber?: string;
  paidAt?: string;
  result?: number;
  message?: string;
};

export async function zibalVerify(
  cfg: ZibalConfig,
  trackId: string,
): Promise<ZibalResult<ZibalVerifyData>> {
  const merchant = resolveMerchant(cfg);
  if (!merchant) return { ok: false, error: "کد پذیرنده (merchant) زیبال تنظیم نشده است." };
  return postJson<ZibalVerifyData>(`${GATEWAY_BASE}/v1/verify`, { merchant, trackId });
}

function zibalErrorMessage(code?: number): string | null {
  if (code === undefined) return null;
  const map: Record<string, string> = {
    "-1": "پارامتر ارسالی نامعتبر است.",
    "-2": "درگاه پرداخت یافت نشد.",
    "-3": "اطلاعات پذیرنده نامعتبر است.",
    "-4": "کد پذیرنده نامعتبر است.",
    "-5": "شماره کارت یا اطلاعات پرداخت نامعتبر است.",
    "-6": "خطای داخلی درگاه.",
    "-7": "مبلغ باید بزرگ‌تر از ۱۰۰۰ ریال باشد.",
    "-8": "تراکنش یافت نشد.",
    "-9": "تراکنش قبلاً تأیید شده است.",
    "-10": "تراکنش ناموفق بود.",
    "-11": "تراکنش در انتظار پرداخت است.",
    "-12": "خطای اعتبارسنجی.",
    "-13": "خطا در بازگشت وجه.",
    "-14": "پرداخت توسط کاربر لغو شد.",
    "-15": "مهلت پرداخت منقضی شده است.",
    "-16": "مبلغ تراکنش با مبلغ اصلی تطابق ندارد.",
    "-17": "تراکنش در وضعیت نامعتبر قرار دارد.",
    "102": "نشست نامعتبر است.",
    "103": "پذیرنده غیرفعال است.",
    "104": "پذیرنده تأیید نشده است.",
    "105": "مبلغ درخواست نامعتبر است.",
  };
  return map[String(code)] ?? null;
}
