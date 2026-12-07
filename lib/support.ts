import type { TicketPriority, TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// ------------------------------------------------------------------
// Support ticket domain: categories (موضوع), status/priority labels and
// creator-role resolution shared by the user-facing /support pages and the
// admin /admin/tickets panel. Centralized so labels never drift apart.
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

// ------------------------------------------------------------------
// Creator role resolution
// ------------------------------------------------------------------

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

/**
 * Batch-resolve the role of each user id passed in. A user can hold multiple
 * facets; we report the most privileged one: admin > partner > subscriber > user.
 * Two extra queries total regardless of how many ids are passed.
 */
export async function resolveCreatorRoles(
  userIds: string[],
): Promise<Map<string, CreatorRoleKey>> {
  const result = new Map<string, CreatorRoleKey>();
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return result;

  const [adminRoles, partners, subscriptions] = await Promise.all([
    prisma.userRole.findMany({
      where: { userId: { in: unique } },
      select: { userId: true },
      distinct: ["userId"],
    }),
    prisma.partnerProfile.findMany({
      where: { userId: { in: unique } },
      select: { userId: true },
    }),
    prisma.userSubscription.findMany({
      where: {
        userId: { in: unique },
        status: "ACTIVE",
        expiresAt: { gt: new Date() },
      },
      select: { userId: true },
      distinct: ["userId"],
    }),
  ]);

  const adminSet = new Set(adminRoles.map((r) => r.userId));
  const partnerSet = new Set(partners.map((p) => p.userId));
  const subscriberSet = new Set(subscriptions.map((s) => s.userId));

  for (const id of unique) {
    if (adminSet.has(id)) result.set(id, "ADMIN");
    else if (partnerSet.has(id)) result.set(id, "PARTNER");
    else if (subscriberSet.has(id)) result.set(id, "SUBSCRIBER");
    else result.set(id, "USER");
  }

  return result;
}

/** Resolve a single creator's role. */
export async function resolveCreatorRole(userId: string): Promise<CreatorRoleKey> {
  const map = await resolveCreatorRoles([userId]);
  return map.get(userId) ?? "USER";
}
