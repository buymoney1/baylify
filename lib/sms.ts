/**
 * SMS delivery adapter.
 *
 * There is no SMS provider configured in this project yet. This module keeps a
 * single, swappable entry point:
 *   - `kavenegar`  → real delivery via the Kavenegar verify/lookup API
 *   - (none) + non-production → logs the code to the server console and returns
 *     it to the caller so the onboarding OTP flow can be exercised locally.
 *   - (none) + production → fails loudly, because we must never silently drop OTPs.
 *
 * Configure with:
 *   SMS_PROVIDER=kavenegar
 *   KAVENEGAR_API_KEY=...
 *   KAVENEGAR_OTP_TEMPLATE=...
 */

export type SmsResult = { ok: true; devCode?: string } | { ok: false; error: string };

export async function sendOtpSms(phone: string, code: string): Promise<SmsResult> {
  const provider = (process.env.SMS_PROVIDER ?? "").toLowerCase();

  if (provider === "kavenegar") {
    const apiKey = process.env.KAVENEGAR_API_KEY;
    const template = process.env.KAVENEGAR_OTP_TEMPLATE;
    if (!apiKey || !template) {
      return { ok: false, error: "سرویس پیامک به‌درستی پیکربندی نشده است." };
    }
    try {
      const url =
        `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json` +
        `?receptor=${encodeURIComponent(phone)}` +
        `&token=${encodeURIComponent(code)}` +
        `&template=${encodeURIComponent(template)}`;
      const response = await fetch(url, { method: "GET" });
      if (!response.ok) {
        return { ok: false, error: "ارسال پیامک ناموفق بود. دوباره تلاش کنید." };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "ارتباط با سرویس پیامک برقرار نشد." };
    }
  }

  // Development console driver.
  if (process.env.NODE_ENV !== "production") {
    console.log(`\n[Bylify][DEV OTP] ${phone} → ${code}\n`);
    return { ok: true, devCode: code };
  }

  return { ok: false, error: "سرویس پیامک پیکربندی نشده است." };
}
