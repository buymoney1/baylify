import { prisma } from "@/lib/prisma";
import type { CreatorRoleKey } from "./support-labels";

// Re-export the client-safe constants so server code can import everything from
// one place. Client components must import directly from lib/support-labels to
// avoid pulling Prisma into the browser bundle.
export * from "./support-labels";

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
