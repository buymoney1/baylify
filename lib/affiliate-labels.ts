// Client-safe labels/tone maps for affiliate enums (no prisma import).

export type StatusTone = "brand" | "green" | "amber" | "red" | "sky" | "gray";

export const APPLICATION_STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار بررسی",
  UNDER_REVIEW: "در حال بررسی",
  APPROVED: "تأیید شده",
  REJECTED: "رد شده",
  NEEDS_CORRECTION: "نیازمند اصلاح",
};

export const APPLICATION_STATUS_TONE: Record<string, StatusTone> = {
  PENDING: "amber",
  UNDER_REVIEW: "sky",
  APPROVED: "green",
  REJECTED: "red",
  NEEDS_CORRECTION: "amber",
};

export const PARTNER_STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار امضا",
  ACTIVE: "فعال",
  SUSPENDED: "تعلیق",
  TERMINATED: "خاتمه",
};

export const PARTNER_STATUS_TONE: Record<string, StatusTone> = {
  PENDING: "amber",
  ACTIVE: "green",
  SUSPENDED: "red",
  TERMINATED: "gray",
};

export const COMMISSION_STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار",
  APPROVED: "تأیید شده",
  AVAILABLE: "قابل برداشت",
  PAID: "پرداخت شده",
  REJECTED: "رد شده",
  REVERSED: "برگشت خورده",
};

export const COMMISSION_STATUS_TONE: Record<string, StatusTone> = {
  PENDING: "amber",
  APPROVED: "sky",
  AVAILABLE: "brand",
  PAID: "green",
  REJECTED: "red",
  REVERSED: "red",
};

export const PAYOUT_STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار",
  UNDER_REVIEW: "در حال بررسی",
  APPROVED: "تأیید شده",
  PROCESSING: "در حال پرداخت",
  PAID: "پرداخت شده",
  REJECTED: "رد شده",
};

export const PAYOUT_STATUS_TONE: Record<string, StatusTone> = {
  PENDING: "amber",
  UNDER_REVIEW: "sky",
  APPROVED: "sky",
  PROCESSING: "brand",
  PAID: "green",
  REJECTED: "red",
};

export const CONTRACT_STATUS_LABEL: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  PUBLISHED: "منتشر شده",
  ARCHIVED: "بایگانی",
};

export const SCOPE_LABEL: Record<string, string> = {
  GLOBAL: "عمومی",
  PLAN: "بر اساس پلن",
  PARTNER: "اختصاصی پارتنر",
  GROUP: "گروهی",
};

/** Toman with Persian digits + thousands separators (no unit word). */
export function toman(n: number): string {
  return new Intl.NumberFormat("fa-IR").format(Math.round(n));
}
