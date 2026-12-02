import Link from "next/link";
import { BadgePercent } from "lucide-react";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Header shortcut shown only to approved partners so they always have one-tap
 * access to their affiliate dashboard. Rendered inside its own Suspense
 * boundary by AppShell so it never blocks page prerendering.
 */
export async function PartnerHeaderLink() {
  const userId = await getSessionUserId();
  if (!userId) return null;

  const partner = await prisma.partnerProfile.findUnique({
    where: { userId },
    select: { status: true },
  });
  if (!partner || partner.status === "TERMINATED") return null;

  return (
    <Link
      href="/partner"
      aria-label="داشبورد همکاری"
      title="داشبورد همکاری"
      className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-brand-soft text-brand transition-colors hover:bg-brand hover:text-on-brand sm:inline-flex sm:w-auto sm:gap-1.5 sm:rounded-full sm:px-3 sm:py-2 sm:text-xs sm:font-bold"
    >
      <BadgePercent className="size-[18px] sm:size-4" />
      <span className="hidden sm:inline">داشبورد همکاری</span>
    </Link>
  );
}
