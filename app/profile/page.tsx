import { Suspense } from "react";
import Link from "next/link";
import {
  CalendarHeart,
  CreditCard,
  LifeBuoy,
  LogOut,
  Ruler,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import type { Gender, TrainingType, FitnessGoal, ExperienceLevel } from "@prisma/client";
import { AppShell } from "@/components/app-shell";
import { BodyMetricDialog } from "@/components/body-metric-dialog";
import { faDate, faDecimal, faNum } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/viewer";
import { logout } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { getAiQuotaStatus } from "@/lib/ai-program";
import { PreferencesForm } from "./settings-forms";
import { ProfileEditForm } from "./edit-form";
import { ProfileTour } from "@/components/app-tours";
import { replayAllTours } from "@/components/spotlight-tour";
import { PartnerRequestWizard } from "./partner-wizard";
import type { OnboardingAnswers } from "@/lib/onboarding";

const GENDER_LABEL: Partial<Record<Gender, string>> = { MALE: "مرد", FEMALE: "زن" };
const TYPE_LABEL: Partial<Record<TrainingType, string>> = {
  BODYBUILDING: "بدنسازی",
  CALISTHENICS: "کلستنیکس",
  HYBRID: "ترکیبی",
};
const GOAL_LABEL: Partial<Record<FitnessGoal, string>> = {
  MUSCLE_GAIN: "عضله‌سازی",
  FAT_LOSS: "چربی‌سوزی",
  STRENGTH: "افزایش قدرت",
  GENERAL_FITNESS: "سلامتی و آمادگی",
  ENDURANCE: "استقامت",
  PERFORMANCE: "عملکرد ورزشی",
  SKILL_DEVELOPMENT: "توسعه مهارت",
  MAINTENANCE: "حفظ وضعیت",
};
const LEVEL_LABEL: Partial<Record<ExperienceLevel, string>> = {
  BEGINNER: "مبتدی",
  INTERMEDIATE: "متوسط",
  ADVANCED: "پیشرفته",
};

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}

async function ProfileContent() {
  const user = await requireViewer();

  const [profile, preferences, metrics, subscription, onboarding, equipmentRows, focusRows, injuryRows] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
    prisma.userPreference.findUnique({ where: { userId: user.id } }),
    prisma.bodyMetric.findMany({
      where: { userId: user.id },
      orderBy: { measuredAt: "desc" },
      take: 6,
    }),
    prisma.userSubscription.findFirst({
      where: { userId: user.id, status: "ACTIVE" },
      orderBy: { expiresAt: "desc" },
      include: { plan: { select: { title: true } } },
    }),
    prisma.onboardingResponse.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { answers: true },
    }),
    prisma.userEquipment.findMany({ where: { userId: user.id }, select: { equipment: true } }),
    prisma.userMuscleFocus.findMany({
      where: { userId: user.id },
      orderBy: { priority: "asc" },
      select: { muscle: true },
    }),
    prisma.userInjury.findMany({
      where: { userId: user.id, isActive: true },
      select: { area: true, description: true },
    }),
  ]);

  const latestMetric = metrics[0] ?? null;
  const quota = await getAiQuotaStatus(user.id);
  const aiEnabled = (profile?.trainingType ?? "BODYBUILDING") === "BODYBUILDING";

  const stored = (onboarding?.answers ?? {}) as OnboardingAnswers;
  const initialAnswers: OnboardingAnswers = {
    ...stored,
    trainingType: profile?.trainingType ?? stored.trainingType ?? "BODYBUILDING",
    goal: profile?.goal ?? stored.goal,
    gender: profile?.gender ?? stored.gender,
    age: profile?.ageAtOnboarding ?? stored.age,
    heightCm: profile?.heightCm ?? stored.heightCm,
    currentWeightKg: latestMetric?.weightKg ?? profile?.currentWeightKg ?? stored.currentWeightKg,
    targetWeightKg: profile?.targetWeightKg ?? stored.targetWeightKg,
    experienceLevel: profile?.experienceLevel ?? stored.experienceLevel,
    location: profile?.trainingLocation ?? stored.location,
    sessionsPerWeek: profile?.sessionsPerWeek ?? stored.sessionsPerWeek,
    sessionDurationMin: profile?.sessionDurationMin ?? stored.sessionDurationMin,
    activityLevel: profile?.activityLevel ?? stored.activityLevel,
    splitType: stored.splitType ?? profile?.preferredSplit,
    equipment: equipmentRows.length ? equipmentRows.map((r) => r.equipment) : stored.equipment,
    muscleFocus: focusRows.length ? focusRows.map((r) => r.muscle) : stored.muscleFocus,
    injuries: injuryRows.length
      ? injuryRows.map((r) => ({ area: r.area, description: r.description ?? undefined }))
      : stored.injuries,
    hasInjury: injuryRows.length ? true : stored.hasInjury,
  };

  return (
    <AppShell title="پروفایل" subtitle="اطلاعات و تنظیمات" userName={user.name} userImage={user.image}>
      {/* Identity card */}
      <section className="hero-surface rounded-card p-5 text-on-brand sm:p-6">
        <div className="flex items-center gap-4">
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.image} alt={user.name ?? "کاربر"} className="size-16 rounded-2xl object-cover ring-2 ring-white/30" />
          ) : (
            <span className="grid size-16 place-items-center rounded-2xl bg-white/15 text-2xl font-extrabold">
              {user.name?.slice(0, 1) ?? <UserRound className="size-7" />}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-xl font-extrabold">{user.name ?? "کاربر ورزام"}</h2>
            <p className="mt-0.5 text-sm text-white/80">
              {[TYPE_LABEL[profile?.trainingType ?? "BODYBUILDING"], GOAL_LABEL[profile?.goal ?? "GENERAL_FITNESS"], LEVEL_LABEL[profile?.experienceLevel ?? "BEGINNER"]]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/10 p-3 text-center">
          <div>
            <p className="text-[11px] text-white/70">قد</p>
            <p className="tnum text-lg font-extrabold">{profile?.heightCm ? faNum(profile.heightCm) : "—"}</p>
          </div>
          <div>
            <p className="text-[11px] text-white/70">وزن</p>
            <p className="tnum text-lg font-extrabold">
              {latestMetric?.weightKg ? faDecimal(latestMetric.weightKg) : profile?.currentWeightKg ? faDecimal(profile.currentWeightKg) : "—"}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-white/70">جنسیت</p>
            <p className="text-lg font-extrabold">{GENDER_LABEL[profile?.gender ?? "MALE"] ?? "—"}</p>
          </div>
        </div>
      </section>

      {/* Body metrics */}
      <section className="mt-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
            <Ruler className="size-5 text-brand" /> اندازه‌های بدن
          </h2>
          <BodyMetricDialog />
        </div>
        {metrics.length === 0 ? (
          <div className="card mt-3 grid place-items-center p-8 text-center">
            <p className="text-sm font-bold text-ink">هنوز اندازه‌گیری ثبت نکرده‌ای</p>
            <p className="mt-1 text-xs text-muted">وزن و درصد چربی‌ات را ثبت کن تا روند پیشرفت شکل بگیرد.</p>
          </div>
        ) : (
          <div className="card mt-3 divide-y divide-line">
            {metrics.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-2 text-sm">
                  <CalendarHeart className="size-4 text-muted" />
                  <span className="font-medium text-ink">{faDate(m.measuredAt)}</span>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="tnum font-bold text-ink">{m.weightKg != null ? `${faDecimal(m.weightKg)} kg` : "—"}</span>
                  {m.bodyFatPercent != null ? (
                    <span className="tnum text-xs text-muted">{faDecimal(m.bodyFatPercent)}٪ چربی</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Edit profile + preferences */}
      <section className="mt-5" data-tour="profile-edit">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <UserRound className="size-5 text-brand" /> ویرایش اطلاعات و برنامه
        </h2>
        <p className="mt-1 text-xs text-muted">
          هر بخشی از اطلاعات آنبوردینگ را می‌توانی تغییر دهی. پس از ذخیره می‌توانی برنامه جدید بسازی.
        </p>
        <div className="mt-4">
          <ProfileEditForm name={user.name ?? ""} initial={initialAnswers} quota={quota} aiEnabled={aiEnabled} />
        </div>
      </section>

      <section className="card mt-5 p-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <Settings2 className="size-5 text-brand" /> تنظیمات تمرین
        </h2>
        <div className="mt-4">
          <PreferencesForm
            workoutReminder={preferences?.workoutReminder ?? false}
            reminderTime={preferences?.reminderTime ?? null}
            restTimerSound={preferences?.restTimerSound ?? true}
            restTimerVibration={preferences?.restTimerVibration ?? true}
            restTimerAutoStart={preferences?.restTimerAutoStart ?? true}
            weightUnit={preferences?.weightUnit ?? "KG"}
          />
        </div>
      </section>

      {/* Subscription */}
      <section className="card mt-5 p-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <CreditCard className="size-5 text-brand" /> اشتراک
        </h2>
        {subscription ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-brand" />
              <div>
                <p className="text-sm font-bold text-ink">{subscription.plan.title}</p>
                <p className="text-xs text-muted">فعال تا {faDate(subscription.expiresAt)}</p>
              </div>
            </div>
            <span className="rounded-full bg-brand px-3 py-1 text-[11px] font-bold text-on-brand">فعال</span>
          </div>
        ) : (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-ink">اشتراک رایگان</p>
              <p className="text-xs text-muted">برای دسترسی کامل به برنامه‌ها ارتقا بده.</p>
            </div>
            <Link href="/pricing" className="rounded-full bg-brand px-4 py-1.5 text-xs font-bold text-on-brand">
              ارتقا
            </Link>
          </div>
        )}
        <Link
          href="/pricing"
          className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:bg-surface-2"
        >
          <span className="text-sm font-bold text-ink">مشاهده پلن‌های اشتراک</span>
          <CreditCard className="size-4 text-brand" />
        </Link>
      </section>

      {/* Affiliate / partner program */}
      <section className="card mt-5 p-5" data-tour="profile-affiliate">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <ShieldCheck className="size-5 text-brand" /> همکاری در فروش
        </h2>
        <p className="mt-2 text-xs text-muted">
          با معرفی Varzam به دیگران، از فروش اشتراک تا ۷۰٪ سهم درآمد کسب کن.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PartnerRequestWizard />
          <Link
            href="/partners"
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-2"
          >
            اطلاعات همکاری
          </Link>
        </div>
      </section>

      {/* Support tickets */}
      <section className="card mt-5 p-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <LifeBuoy className="size-5 text-brand" /> پشتیبانی
        </h2>
        <p className="mt-2 text-xs text-muted">
          سوال یا مشکلی داری؟ تیکت بزن تا تیم پشتیبانی ورزام کمکت کنه.
        </p>
        <Link
          href="/support"
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-bold text-on-brand transition-opacity hover:opacity-90"
        >
          <LifeBuoy className="size-3.5" /> تیکت‌های پشتیبانی
        </Link>
      </section>

      {/* Help & tour replay */}
      <section className="card mt-5 p-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
          <Settings2 className="size-5 text-brand" /> راهنمای اپلیکیشن
        </h2>
        <p className="mt-2 text-xs text-muted">
          راهنمای گام‌به‌گام بخش‌های مختلف برنامه را هر زمان که خواستی دوباره ببین.
        </p>
        <button
          type="button"
          onClick={replayAllTours}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-bold text-on-brand transition hover:opacity-90"
        >
          <Sparkles className="size-3.5" /> پخش دوباره راهنما
        </button>
      </section>

      {/* Logout */}
      <section className="mt-5">
        <form action={logout}>
          <SubmitButton
            pendingText="در حال خروج…"
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-bold text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <LogOut className="size-4" /> خروج از حساب
          </SubmitButton>
        </form>
      </section>
      <ProfileTour />
    </AppShell>
  );
}

function ProfileSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="h-40 animate-pulse rounded-card bg-surface-2" />
        <div className="mt-5 h-32 animate-pulse rounded-card bg-surface-2" />
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-card bg-surface-2" />
          <div className="h-64 animate-pulse rounded-card bg-surface-2" />
        </div>
      </div>
    </div>
  );
}
