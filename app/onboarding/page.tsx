import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOnboardingState } from "@/lib/onboarding";
import { OnboardingWizard } from "./wizard";

export const metadata: Metadata = {
  title: "ساخت پروفایل | Bylify",
  description: "چند قدم کوتاه تا ساخت برنامه تمرینی اختصاصی بایلیفای.",
};

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <OnboardingContent />
    </Suspense>
  );
}

async function OnboardingContent() {
  const userId = await getSessionUserId();

  if (userId) {
    let user;
    try {
      user = await prisma.user.findUnique({
        where: { id: userId },
        select: { isOnboarded: true },
      });
    } catch (error) {
      console.error("onboarding user lookup failed", error);
      return <OnboardingWizard initialLastStep={0} initialAnswers={{}} hasPhone={false} />;
    }
    if (user?.isOnboarded) redirect("/");
  }

  if (!userId) {
    return <OnboardingWizard initialLastStep={0} initialAnswers={{}} hasPhone={false} />;
  }

  const state = await getOnboardingState(userId);
  return (
    <OnboardingWizard
      initialLastStep={state.lastStep}
      initialAnswers={state.answers}
      hasPhone={state.hasPhone}
    />
  );
}

function OnboardingSkeleton() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      <div className="h-2 w-full animate-pulse rounded-full bg-surface-2" />
      <div className="mt-10 space-y-3">
        <div className="h-8 w-2/3 animate-pulse rounded-xl bg-surface-2" />
        <div className="h-4 w-1/2 animate-pulse rounded-lg bg-surface-2" />
      </div>
      <div className="mt-10 h-40 animate-pulse rounded-3xl bg-surface-2" />
    </main>
  );
}
