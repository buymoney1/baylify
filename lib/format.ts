const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Convert Persian/Arabic-Indic digits to ASCII digits (for input parsing). */
export function toEnglishDigits(input: string) {
  return input
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

/** Normalize an Iranian phone number for storage/lookup. */
export function normalizePhone(input: string) {
  return toEnglishDigits(input)
    .replace(/[\s\-()]/g, "")
    .replace(/^\+98/, "0")
    .replace(/^0098/, "0")
    .replace(/^98(?=9)/, "0");
}

/** True for a normalized, valid Iranian mobile number (09xxxxxxxxx). */
export function isValidIranMobile(input: string) {
  return /^09\d{9}$/.test(normalizePhone(input));
}

const numberFormatter = new Intl.NumberFormat("fa-IR");
const decimalFormatter = new Intl.NumberFormat("fa-IR", {
  maximumFractionDigits: 1,
});

export function faNum(n: number) {
  return numberFormatter.format(n);
}

export function faDecimal(n: number) {
  return decimalFormatter.format(n);
}

const dateFormatter = new Intl.DateTimeFormat("fa-IR", {
  day: "numeric",
  month: "long",
});

const weekdayFormatter = new Intl.DateTimeFormat("fa-IR", {
  weekday: "long",
});

export function faDate(date: Date | string) {
  const value = typeof date === "string" ? new Date(date) : date;
  return dateFormatter.format(value);
}

export function faWeekday(date: Date) {
  return weekdayFormatter.format(date);
}

const dayFormatter = new Intl.DateTimeFormat("fa-IR", { day: "numeric" });

/** Persian-calendar day-of-month as Persian digits. */
export function faDay(date: Date) {
  return dayFormatter.format(date);
}

/** "امروز" / "دیروز" / formatted date, based on calendar days. */
export function faRelativeDate(date: Date | string) {
  const value = typeof date === "string" ? new Date(date) : date;
  const today = new Date();
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const startOfValue = new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
  );
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfValue.getTime()) / 86_400_000,
  );

  if (diffDays === 0) return "امروز";
  if (diffDays === 1) return "دیروز";
  return faDate(value);
}
