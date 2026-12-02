import { notFound } from "next/navigation";
import { getSessionUserId } from "./auth";
import { prisma } from "./prisma";

// ------------------------------------------------------------------
// Role-Based Access Control for the admin panel.
// All checks run on the server. Hiding UI alone is never trusted.
// Role codes and permission codes are seeded into the database.
// ------------------------------------------------------------------

export const PERMISSIONS = {
  partnersView: "partners.view",
  partnersApplications: "partners.applications",
  partnersContracts: "partners.contracts",
  partnersCommissions: "partners.commissions",
  partnersPayouts: "partners.payouts",
  partnersSettings: "partners.settings",
  partnersReports: "partners.reports",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export type AdminContext = {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isSuperAdmin: boolean;
};

/** Load the admin context for a user, or null when they hold no admin role. */
export async function getAdminContext(userId: string): Promise<AdminContext | null> {
  const userRoles = await prisma.userRole.findMany({
    where: { userId },
    select: { roleId: true },
  });
  if (!userRoles.length) return null;

  const roleIds = userRoles.map((r) => r.roleId);
  const [roles, rolePerms] = await Promise.all([
    prisma.adminRole.findMany({
      where: { id: { in: roleIds } },
      select: { id: true, code: true },
    }),
    prisma.rolePermission.findMany({
      where: { roleId: { in: roleIds } },
      include: { permission: { select: { code: true } } },
    }),
  ]);

  const roleCodes = roles.map((r) => r.code);
  const isSuperAdmin = roleCodes.includes("SUPER_ADMIN");
  const permissions = new Set<string>();
  if (isSuperAdmin) {
    Object.values(PERMISSIONS).forEach((p) => permissions.add(p));
  } else {
    for (const rp of rolePerms) permissions.add(rp.permission.code);
  }

  return { userId, roleCodes, permissions, isSuperAdmin };
}

/** True when the user is an admin (holds any admin role). */
export async function isAdmin(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const count = await prisma.userRole.count({ where: { userId } });
  return count > 0;
}

/**
 * Guard an admin page/action. Requires a session, an admin role, and (when
 * given) the specific permission. Triggers 404 when unauthorized so we don't
 * leak the existence of admin areas.
 */
export async function requireAdmin(permission?: PermissionCode): Promise<AdminContext> {
  const userId = await getSessionUserId();
  if (!userId) notFound();

  const ctx = await getAdminContext(userId);
  if (!ctx) notFound();
  if (permission && !ctx.permissions.has(permission)) notFound();

  return ctx;
}

export function can(ctx: AdminContext, permission: PermissionCode): boolean {
  return ctx.isSuperAdmin || ctx.permissions.has(permission);
}
