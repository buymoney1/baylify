import { getSmsConfig, smsIsUsable } from "@/lib/sms-config";
import { sendEventSms } from "@/lib/sms-events";

/**
 * SMS delivery entry point for the OTP flow.
 *
 * OTPs route through the unified SMS engine using the `auth.otp` event template
 * (editable + toggleable from the admin panel). Behaviour:
 *   • SMS.ir configured + enabled → real delivery.
 *   • Not configured + non-production → log the code server-side and return it
 *     to the caller so local testing works without a provider.
 *   • Not configured + production → fail loudly (never silently drop OTPs).
 */

export type SmsResult = { ok: true; devCode?: string } | { ok: false; error: string };

export async function sendOtpSms(phone: string, code: string): Promise<SmsResult> {
  const cfg = await getSmsConfig();

  if (smsIsUsable(cfg)) {
    const res = await sendEventSms({
      eventKey: "auth.otp",
      phone,
      variables: { code },
      dedupe: false, // every OTP must actually be delivered
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: res.error };
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`\n[Varzam][DEV OTP] ${phone} → ${code}\n`);
    return { ok: true, devCode: code };
  }

  return { ok: false, error: "سرویس پیامک پیکربندی نشده است." };
}
