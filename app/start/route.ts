import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Smart entry point for the landing "Start" CTA.
 * - Authenticated + onboarded → dashboard
 * - Authenticated + not yet onboarded → continue onboarding
 * - No session (a new or logged-out visitor) → onboarding (start the journey)
 *
 * Existing users who want to sign back in use the explicit "Login" button which
 * points straight at `/login`.
 */
export async function GET() {
  const userId = await getSessionUserId();

  if (userId) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { isOnboarded: true },
      });
      if (user?.isOnboarded) redirect("/");
    } catch (error) {
      console.error("start route lookup failed", error);
    }
    redirect("/onboarding");
  }

  redirect("/onboarding");
}
