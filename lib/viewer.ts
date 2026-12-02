import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type Viewer = {
  id: string;
  name: string | null;
  image: string | null;
  isOnboarded: boolean;
  status: string;
};

/**
 * Resolve the authenticated, onboarded, active viewer for user pages.
 * Redirects appropriately when the session is missing or incomplete.
 * Call inside a <Suspense> boundary; do not wrap in try/catch (redirect needs it).
 */
export async function requireViewer(): Promise<Viewer> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, image: true, isOnboarded: true, status: true },
  });
  if (!user) redirect("/login");
  if (!user.isOnboarded) redirect("/onboarding");
  if (user.status !== "ACTIVE") redirect("/login");

  return user;
}
