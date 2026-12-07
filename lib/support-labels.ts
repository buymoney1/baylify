import type { TicketPriority, TicketStatus } from "@prisma/client";

// ------------------------------------------------------------------
// Client-safe support-ticket labels and constants.
// This module MUST NOT import anything server-only (e.g. Prisma) because it is
// imported by client components. Server helpers that touch the DB live in
// lib/support.ts, which re-exports everything from here.
// ------------------------------------------------------------------

export const TICKET_CATEGORIES = [
  { key: "ACCOUNT", label: "حساب کاربری" },
  { key: "PAYMENT", label: "پرداخت و اشتراک" },
  { key: "TRAINING", label: "برنامه و تمرین" },
  { key: "TECHNICAL", label: "مشکل فنی" },
  { key: "SUGGESTION", label: "پیشنهاد و انتقاد" },
  { key: "OTHER", label: "سایر" },
] as const;

export type TicketCategoryKey = (typeof TICKET_CATEGORIES)[number]["key"];

const CATEGORY_LABELS = new Map<string, string>(
  TICKET_CATEGORIES.map((c) => [c.key, c.label]),
);

export function categoryLabel(key: string | null | undefined): string {
  if (!key) return "عمومی";
  return CATEGORY_LABELS.get(key) ?? "عمومی";
}

export function isValidCategory(key: string): key is TicketCategoryKey {
  return CATEGORY_LABELS.has(key);
}

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "باز",
  IN_PROGRESS: "در حال بررسی",
  WAITING_FOR_USER: "در انتظار پاسخ شما",
  RESOLVED: "حل‌شده",
  CLOSED: "بسته",
};

export type TicketTone = "brand" | "green" | "amber" | "red" | "sky" | "gray";

export const TICKET_STATUS_TONES: Record<TicketStatus, TicketTone> = {
  OPEN: "amber",
  IN_PROGRESS: "sky",
  WAITING_FOR_USER: "brand",
  RESOLVED: "green",
  CLOSED: "gray",
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  LOW: "کم",
  NORMAL: "معمولی",
  HIGH: "زیاد",
  URGENT: "فوری",
};

export const TICKET_PRIORITY_TONES: Record<TicketPriority, TicketTone> = {
  LOW: "gray",
  NORMAL: "sky",
  HIGH: "amber",
  URGENT: "red",
};

/** Statuses a ticket is considered still "active" (not closed/resolved). */
export const ACTIVE_TICKET_STATUSES: TicketStatus[] = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
];

export type CreatorRoleKey = "ADMIN" | "PARTNER" | "SUBSCRIBER" | "USER";

export const CREATOR_ROLE_LABELS: Record<CreatorRoleKey, string> = {
  ADMIN: "مدیر",
  PARTNER: "همکار",
  SUBSCRIBER: "مشترک",
  USER: "کاربر",
};

export const CREATOR_ROLE_TONES: Record<CreatorRoleKey, TicketTone> = {
  ADMIN: "red",
  PARTNER: "sky",
  SUBSCRIBER: "green",
  USER: "gray",
};
