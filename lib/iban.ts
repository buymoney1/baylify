// Iranian IBAN (شبا) validation per ISO 13616. Client + server safe.

/** Convert Persian/Arabic digits to ASCII and strip spaces/dashes, uppercase. */
export function normalizeIban(raw: string): string {
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  const arabic = "٠١٢٣٤٥٦٧٨٩";
  return raw
    .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/[\s\-]/g, "")
    .toUpperCase();
}

/**
 * Validate an Iranian IBAN. Returns an error message or null when valid.
 * Iran IBAN: "IR" + 24 digits = 26 characters, with valid mod-97 checksum.
 */
export function validateIranIban(raw: string): string | null {
  const iban = normalizeIban(raw);
  if (!iban) return "شماره شبا را وارد کنید.";
  if (!iban.startsWith("IR")) return "شماره شبا باید با IR شروع شود.";
  if (!/^IR\d{24}$/.test(iban)) return "شماره شبا باید ۲۴ رقم پس از IR داشته باشد (۲۶ کاراکتر).";

  // Mod-97 check
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (ch) =>
    String(ch.charCodeAt(0) - 55),
  );
  let remainder = 0;
  for (const d of digits) {
    remainder = (remainder * 10 + Number(d)) % 97;
  }
  if (remainder !== 1) return "شماره شبا معتبر نیست (خطای کنترلی).";
  return null;
}

/** Group an IBAN for display: IR00 0000 0000 0000 0000 0000 00 */
export function formatIban(raw: string): string {
  const iban = normalizeIban(raw);
  return iban.replace(/(.{4})/g, "$1 ").trim();
}
