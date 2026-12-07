import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronLeft,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  Layers,
  LibraryBig,
  Play,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  User,
  Weight,
  type LucideIcon,
} from "lucide-react";

import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getHomeData, type HomeData } from "@/lib/dashboard";
import { faDate, faDay, faDecimal, faNum, faRelativeDate, faWeekday } from "@/lib/format";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import { BodyMetricDialog } from "@/components/body-metric-dialog";
import { HomeTour } from "@/components/app-tours";

const SPLIT_LABEL: Record<string, string> = {
  AUTO: "خودکار",
  FULL_BODY: "تمام بدن",
  UPPER_LOWER: "بالا / پایین",
  PUSH_PULL_LEGS: "فشار / کشش / پا",
  BRO_SPLIT: "تفکیکی",
  CUSTOM: "سفارشی",
  SKILL_BASED: "مهارت‌محور",
};

const SKILL_STATUS: Record<string, string> = {
  NOT_STARTED: "شروع نشده",
  LEARNING: "در حال یادگیری",
  ACHIEVED: "کسب شده",
  MAINTAINING: "حفظ مهارت",
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "صبح بخیر";
  if (hour < 17) return "وقت بخیر";
  return "شب بخیر";
}

export default function HomePage() {
  return (
    <div className="min-h-dvh min-w-0 overflow-x-clip">
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}

async function HomeContent() {
  // Reading the session is intentionally NOT wrapped in try/catch: Next uses
  // that access to mark this subtree dynamic. A DB failure is handled below.
  const userId = await getSessionUserId();
  if (!userId) {
    return <GuestHome />;
  }

  let user;
  try {
    user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, preferences: true },
    });
  } catch (error) {
    console.error("user lookup failed", error);
    return (
      <AuthedLayout name="ورزشکار" image={null} unread={0}>
        <ErrorState message="ارتباط با سرور برقرار نشد." />
      </AuthedLayout>
    );
  }

  if (!user) {
    return <GuestHome />;
  }

  if (!user.isOnboarded) {
    redirect("/onboarding");
  }

  const name = user.name?.trim() || "ورزشکار";
  const image = user.image ?? null;
  const result = await getHomeData(user.id, user.profile?.trainingType ?? null);

  if (!result.ok) {
    return (
      <AuthedLayout name={name} image={image} unread={0}>
        <ErrorState message={result.error} />
      </AuthedLayout>
    );
  }

  return (
    <AuthedLayout
      name={name}
      image={image}
      unread={result.data.unreadNotifications}
    >
      <Dashboard data={result.data} />
    </AuthedLayout>
  );
}

/* ------------------------------------------------------------------ */
/* Layout & chrome                                                     */
/* ------------------------------------------------------------------ */

function AuthedLayout({
  name,
  image,
  unread,
  children,
}: {
  name: string;
  image: string | null;
  unread: number;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 overflow-x-clip pb-28 lg:pb-12">
      <AppHeader name={name} image={image} unread={unread} />
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        {children}
      </main>
      <div className="mt-12">
        <SiteFooter />
      </div>
      <BottomNav />
    </div>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5">
      <BrandLogo />
      <span className="hidden text-xl font-extrabold tracking-tight text-ink sm:block">
        Varzam
      </span>
    </Link>
  );
}

function Avatar({ name, image }: { name: string; image: string | null }) {
  if (image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt={name}
        className="size-10 rounded-full object-cover ring-2 ring-surface"
      />
    );
  }
  return (
    <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-sm font-extrabold text-brand ring-2 ring-surface">
      {name.slice(0, 1)}
    </span>
  );
}

function AppHeader({
  name,
  image,
  unread,
}: {
  name: string;
  image: string | null;
  unread: number;
}) {
  return (
    <header className="sticky top-0 z-30 min-w-0 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
      <div className="mx-auto flex h-16 w-full max-w-6xl min-w-0 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Logo />
          <div className="ms-1 flex min-w-0 flex-col leading-tight">
            <span className="hidden text-[11px] text-muted sm:block">
              {greeting()}
            </span>
            <span className="max-w-[7.5rem] truncate text-sm font-bold text-ink">
              {name}
            </span>
          </div>
        </div>

        <DesktopNav />

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Link
            href="/notifications"
            aria-label="اعلان‌ها"
            className="relative grid size-10 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-surface-2"
          >
            <Bell className="size-[18px]" strokeWidth={1.9} />
            {unread > 0 ? (
              <span className="absolute -end-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-on-brand">
                {unread > 9 ? "۹+" : faNum(unread)}
              </span>
            ) : null}
          </Link>
          <Link href="/profile" aria-label="پروفایل">
            <Avatar name={name} image={image} />
          </Link>
        </div>
      </div>
    </header>
  );
}

function GuestHeader() {
  return (
    <header className="mx-auto flex w-full max-w-6xl min-w-0 items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
      <Logo />
      <div className="flex shrink-0 items-center gap-2">
        <ThemeToggle />
        <Link
          href="/login"
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90"
        >
          ورود
        </Link>
      </div>
    </header>
  );
}

function SectionHeader({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-[11px] font-semibold tracking-wide text-brand">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="mt-0.5 truncate text-lg font-extrabold text-ink">{title}</h2>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Authenticated dashboard                                             */
/* ------------------------------------------------------------------ */

function Dashboard({ data }: { data: HomeData }) {
  const isCalisthenics =
    data.trainingType === "CALISTHENICS" || data.trainingType === "HYBRID";

  return (
    <div className="min-w-0 space-y-5 lg:space-y-6">
      <Hero data={data} />

      {data.hasProgram ? <WeeklyStats stats={data.stats} /> : null}

      <div className="grid min-w-0 gap-5 lg:grid-cols-12 lg:gap-6">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <WeeklyActivity weekly={data.weekly} />
          {data.hasProgram ? (
            <ProgramProgress program={data.program} />
          ) : (
            <StartSteps />
          )}
          <RecentActivity data={data} />
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-5">
          <BodyMetricsCard body={data.body} />
          {isCalisthenics ? <SkillsCard skills={data.skills} /> : null}
          <QuickAccess isCalisthenics={isCalisthenics} />
        </div>
      </div>
      {data.hasProgram ? <HomeTour /> : null}
    </div>
  );
}

function Hero({ data }: { data: HomeData }) {
  const { hero, program } = data;

  if (hero.kind === "no-program") {
    return <StartHero />;
  }

  if (hero.kind === "rest") {
    return (
      <section className="hero-surface relative min-w-0 overflow-hidden rounded-[2rem] px-6 py-7 text-white sm:px-8 sm:py-9 lg:px-10 lg:py-10">
        <HeroDecoration />
        <div className="relative min-w-0 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold ring-1 ring-white/20 backdrop-blur">
            <Sparkles className="size-3.5" />
            ریکاوری
          </span>
          <h1 className="mt-4 text-[1.9rem] font-extrabold leading-[1.12] tracking-tight sm:text-5xl">
            امروز روز استراحت است
          </h1>
          <p className="mt-2.5 max-w-md text-sm leading-6 text-white/75">
            بدن با ریکاوری قوی‌تر می‌شود. خواب کافی، تغذیهٔ مناسب و کمی تحرک سبک،
            آماده‌ات می‌کند برای جلسهٔ بعدی.
          </p>

          {hero.nextSessionAt ? (
            <div className="mt-6 inline-flex max-w-full items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 text-sm ring-1 ring-white/15 backdrop-blur">
              <CalendarDays className="size-4 shrink-0 text-white/80" />
              <span className="shrink-0 text-white/70">تمرین بعدی:</span>
              <span className="truncate font-bold">
                {faWeekday(new Date(hero.nextSessionAt))}
              </span>
              <span className="truncate text-white/70">
                {faDate(new Date(hero.nextSessionAt))}
              </span>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/program"
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-[#0b4634] transition hover:bg-white/90"
            >
              <CalendarDays className="size-4" />
              دیدن برنامه هفته
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isContinue = hero.kind === "in-progress";
  const href = hero.sessionId ? `/workout/${hero.sessionId}` : "/program";

  return (
    <section className="hero-surface relative min-w-0 overflow-hidden rounded-[1.85rem] px-5 py-7 text-white sm:rounded-[2rem] sm:px-8 sm:py-9 lg:px-10 lg:py-10">
      <HeroDecoration />
      <div className="relative min-w-0 max-w-2xl">
        {/* Badges */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold ring-1 ring-white/20 backdrop-blur sm:px-3 sm:text-[11px]">
            <Sparkles className="size-3 sm:size-3.5" />
            {isContinue ? "در حال تمرین" : "تمرین امروز"}
          </span>
          {program ? (
            <span className="max-w-[8rem] truncate rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-medium text-white/85 ring-1 ring-white/15 sm:max-w-full sm:px-3 sm:text-[11px]">
              {program.title}
            </span>
          ) : null}
          {hero.focus ? (
            <span className="max-w-[8rem] truncate rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-medium text-white/85 ring-1 ring-white/15 sm:max-w-full sm:px-3 sm:text-[11px]">
              {hero.focus}
            </span>
          ) : null}
        </div>

        {/* عنوان */}
        <h1 className="mt-3.5 text-[1.75rem] font-extrabold leading-[1.15] tracking-tight sm:mt-4 sm:text-4xl lg:text-5xl">
          {isContinue ? "ادامه بده، نزدیکش هستی" : "وقتشه قوی‌تر بشی"}
        </h1>

        {/* توضیح */}
        <p className="mt-2 max-w-md text-[13px] leading-5 text-white/75 sm:mt-2.5 sm:text-sm sm:leading-6">
          {hero.title ? `${hero.title} آماده است.` : "جلسهٔ امروزت آماده است."}{" "}
          تمرکز کن، هر ست یک قدم به رکورد بعدی نزدیک‌تر است.
        </p>

        {/* Metrics — کارت‌های شیشه‌ای حفظ می‌شوند، فقط کمی جمع‌وجورتر */}
        <dl className="mt-5 grid w-full max-w-md grid-cols-3 gap-2 sm:mt-6">
          <HeroMetric icon={Dumbbell} label="حرکت" value={faNum(hero.exerciseCount)} />
          <HeroMetric icon={Layers} label="ست" value={faNum(hero.setCount)} />
          <HeroMetric
            icon={Clock}
            label="دقیقه"
            value={hero.estimatedMinutes != null ? faNum(hero.estimatedMinutes) : "—"}
          />
        </dl>

        {/* CTA — موبایل: اصلی تمام‌عرض + دومی زیرش، دسکتاپ: کنار هم */}
        <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <Link
            href={href}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-[#0b4634] shadow-lg shadow-black/10 transition hover:bg-white/90 sm:w-auto"
          >
            <Play className="size-4 fill-current" />
            {isContinue ? "ادامه تمرین" : "شروع تمرین"}
          </Link>
          <Link
            href="/program"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/25 px-5 py-2.5 text-[13px] font-semibold text-white/90 transition hover:bg-white/10 sm:w-auto sm:py-3 sm:text-sm"
          >
            مشاهده برنامه
            <ChevronLeft className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function HeroDecoration() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute -end-16 -top-24 size-80 max-w-none text-white"
      viewBox="0 0 200 200"
      fill="none"
    >
      <circle cx="100" cy="100" r="78" stroke="currentColor" strokeOpacity="0.16" />
      <circle cx="100" cy="100" r="58" stroke="currentColor" strokeOpacity="0.12" />
      <circle cx="100" cy="100" r="38" stroke="currentColor" strokeOpacity="0.08" />
      <path
        d="M24 150 C 60 120, 90 170, 178 96"
        stroke="currentColor"
        strokeOpacity="0.12"
        strokeWidth="2"
      />
    </svg>
  );
}

function HeroMetric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-white/10 px-3 py-2.5 ring-1 ring-white/10 backdrop-blur">
      <dt className="flex min-w-0 items-center gap-1 text-[11px] text-white/60">
        <Icon className="size-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="tnum mt-1 truncate text-xl font-extrabold">{value}</dd>
    </div>
  );
}

function StartHero() {
  return (
    <section className="hero-surface relative min-w-0 overflow-hidden rounded-[2rem] px-6 py-8 text-white sm:px-8 sm:py-10 lg:px-10 lg:py-12">
      <HeroDecoration />
      <div className="relative min-w-0 max-w-2xl">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold ring-1 ring-white/20 backdrop-blur">
          <Target className="size-3.5" />
          شروع مسیر
        </span>
        <h1 className="mt-4 text-[2rem] font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
          مسیرت رو شروع کن
        </h1>
        <p className="mt-3 max-w-md text-sm leading-6 text-white/75">
          اولین برنامهٔ تمرینی شخصی‌سازی‌شده‌ات را بساز. هدف، سطح و تجهیزاتت را
          مشخص کن تا Varzam مسیر تمرین را برایت طراحی کند.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/program"
            className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-[#0b4634] shadow-lg shadow-black/10 transition hover:bg-white/90"
          >
            <Sparkles className="size-4" />
            ساخت برنامه تمرینی
          </Link>
          <Link
            href="/exercises"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-5 py-3 text-sm font-semibold text-white/90 transition hover:bg-white/10"
          >
            مرور بانک حرکات
            <ChevronLeft className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function WeeklyStats({ stats }: { stats: HomeData["stats"] }) {
  const items: { icon: LucideIcon; value: string; label: string }[] = [
    { icon: Dumbbell, value: faNum(stats.sessionsThisWeek), label: "جلسه این هفته" },
    { icon: Flame, value: faNum(stats.streakDays), label: "روز استمرار" },
    { icon: TrendingUp, value: faNum(Math.round(stats.volumeKg)), label: "کیلوگرم حجم" },
    { icon: Trophy, value: faNum(stats.personalRecords), label: "رکورد شخصی" },
  ];

  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4" data-tour="home-stats">
      {items.map((item) => (
        <div key={item.label} className="card min-w-0 p-4">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand">
            <item.icon className="size-[18px]" strokeWidth={2} />
          </span>
          <p className="tnum mt-3 truncate text-2xl font-extrabold leading-none text-ink">
            {item.value}
          </p>
          <p className="mt-1.5 truncate text-xs text-muted">{item.label}</p>
        </div>
      ))}
    </div>
  );
}

function WeeklyActivity({ weekly }: { weekly: HomeData["weekly"] }) {
  return (
    <section className="card min-w-0 overflow-hidden p-5" data-tour="home-weekly">
      <SectionHeader
        eyebrow="این هفته"
        title="فعالیت هفتگی"
        action={
          <span className="text-xs font-medium text-muted">
            {faNum(weekly.completedCount)} جلسه انجام شده
          </span>
        }
      />
      <div className="no-scrollbar mt-4 flex w-full min-w-0 gap-2 overflow-x-auto pb-1">
        {weekly.days.map((day) => (
          <DayPill key={day.key} day={day} />
        ))}
      </div>
    </section>
  );
}

const DAY_STYLES: Record<
  HomeData["weekly"]["days"][number]["state"],
  string
> = {
  done: "border-transparent bg-brand text-on-brand",
  today: "border-brand bg-brand-soft text-ink",
  planned: "border-line bg-surface text-ink",
  rest: "border-line bg-surface-2/60 text-muted",
};

function DayPill({ day }: { day: HomeData["weekly"]["days"][number] }) {
  const isDone = day.state === "done";
  return (
    <div
      className={`flex min-w-[3.5rem] shrink-0 flex-col items-center gap-2 rounded-2xl border px-1.5 py-3 ${DAY_STYLES[day.state]}`}
    >
      <span className="text-[11px] font-medium opacity-80">{day.label}</span>
      <span
        className={`tnum grid size-8 place-items-center rounded-full text-sm font-bold ${
          isDone
            ? "bg-white/25"
            : day.state === "today"
              ? "bg-brand text-on-brand"
              : "bg-surface-2 text-ink"
        }`}
      >
        {isDone ? <Check className="size-4" strokeWidth={3} /> : faDay(day.date)}
      </span>
    </div>
  );
}

function ProgramProgress({ program }: { program: HomeData["program"] }) {
  return (
    <section id="program" className="card min-w-0 p-5" data-tour="home-program">
      <SectionHeader
        eyebrow="برنامه فعال"
        title="پیشرفت برنامه"
        action={
          <Link
            href="/program"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand"
          >
            مشاهده برنامه
            <ChevronLeft className="size-3.5" />
          </Link>
        }
      />

      {program ? (
        <>
          <div className="mt-5 flex min-w-0 items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="tnum text-4xl font-extrabold leading-none text-ink">
                {faNum(program.progressPercent)}
                <span className="text-lg font-bold">٪</span>
              </p>
              <p className="mt-2 truncate text-xs text-muted">
                هفتهٔ {faNum(program.weekNumber)} از {faNum(program.totalWeeks)}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand">
              {faNum(program.remainingWeeks)} هفته باقی
            </span>
          </div>

          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-700"
              style={{ width: `${program.progressPercent}%` }}
            />
          </div>

          <p className="mt-3 truncate text-xs text-muted">
            {program.title} · {SPLIT_LABEL[program.splitType] ?? program.splitType}
          </p>
        </>
      ) : (
        <EmptyState
          icon={Target}
          title="برنامه‌ای فعال نیست"
          description="برای دیدن پیشرفت، ابتدا یک برنامهٔ تمرینی بساز."
          action={
            <Link
              href="/program"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-on-brand"
            >
              ساخت برنامه
            </Link>
          }
        />
      )}
    </section>
  );
}

function StartSteps() {
  const steps = [
    { icon: Target, title: "هدفت را انتخاب کن", desc: "عضله‌سازی، کاهش چربی یا مهارت." },
    { icon: Dumbbell, title: "سطح و تجهیزاتت را بگو", desc: "برنامه متناسب با تو ساخته می‌شود." },
    { icon: Flame, title: "تمرین را شروع کن", desc: "هر جلسه یک قدم به جلو." },
  ];
  return (
    <section id="program" className="card min-w-0 p-5">
      <SectionHeader eyebrow="اولین قدم" title="چطور شروع کنی" />
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex min-w-0 items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
              <step.icon className="size-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink">
                {faNum(index + 1)}. {step.title}
              </p>
              <p className="mt-0.5 text-xs text-muted">{step.desc}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function RecentActivity({ data }: { data: HomeData }) {
  type Item = { icon: LucideIcon; title: string; meta: string };
  const items: Item[] = [];

  if (data.lastSession) {
    const minutes = data.lastSession.durationSeconds
      ? Math.round(data.lastSession.durationSeconds / 60)
      : null;
    items.push({
      icon: Dumbbell,
      title: data.lastSession.title,
      meta: `${faRelativeDate(data.lastSession.completedAt)}${
        minutes ? ` · ${faNum(minutes)} دقیقه` : ""
      }`,
    });
  }
  if (data.lastPr) {
    items.push({
      icon: Trophy,
      title: `رکورد جدید · ${data.lastPr.exerciseName}`,
      meta: `${faDecimal(data.lastPr.weightKg)} کیلوگرم · ${faRelativeDate(data.lastPr.date)}`,
    });
  }
  if (data.body.measuredAt && data.body.weightKg != null) {
    items.push({
      icon: Weight,
      title: "ثبت وزن",
      meta: `${faDecimal(data.body.weightKg)} کیلوگرم · ${faRelativeDate(data.body.measuredAt)}`,
    });
  }

  return (
    <section id="recent" className="card min-w-0 p-5">
      <SectionHeader
        eyebrow="تاریخچه"
        title="فعالیت اخیر"
        action={
          items.length > 0 ? (
            <Link
              href="/stats"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand"
            >
              همه
              <ChevronLeft className="size-3.5" />
            </Link>
          ) : undefined
        }
      />

      {items.length > 0 ? (
        <ul className="mt-4 divide-y divide-line">
          {items.map((item, index) => (
            <li
              key={index}
              className="flex min-w-0 items-center gap-3 py-3 first:pt-0 last:pb-0"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                <item.icon className="size-[18px]" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">
                  {item.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted">{item.meta}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Activity}
          title="هنوز فعالیتی ثبت نشده"
          description="اولین جلسهٔ تمرینت را ثبت کن تا تاریخچه‌ات اینجا شکل بگیرد."
          action={
            <Link
              href="/program"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-on-brand"
            >
              شروع اولین تمرین
            </Link>
          }
        />
      )}
    </section>
  );
}

function BodyMetricsCard({ body }: { body: HomeData["body"] }) {
  const hasWeight = body.weightKg != null;
  return (
    <section id="profile" className="card min-w-0 p-5">
      <SectionHeader eyebrow="بدن" title="اندازه‌های بدن" />

      {hasWeight ? (
        <>
          <div className="mt-4 flex min-w-0 items-end gap-2">
            <p className="tnum text-4xl font-extrabold leading-none text-ink">
              {faDecimal(body.weightKg as number)}
            </p>
            <span className="mb-1 shrink-0 text-sm text-muted">کیلوگرم</span>
            {body.deltaKg != null && body.deltaKg !== 0 ? (
              <span className="mb-1 ms-auto inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface-2 px-2 py-1 text-xs font-semibold text-ink">
                <ArrowUpRight
                  className={`size-3.5 ${body.deltaKg < 0 ? "rotate-90" : ""}`}
                />
                {faDecimal(Math.abs(body.deltaKg))} کیلو
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {body.measuredAt
              ? `آخرین ثبت: ${faRelativeDate(body.measuredAt)}`
              : "آخرین اندازه‌گیری"}
          </p>
          <div className="mt-4">
            <BodyMetricDialog className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:border-brand/40 hover:text-brand" />
          </div>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm leading-6 text-muted">
            هنوز اندازه‌گیری ثبت نکردی. با ثبت وزن، روند پیشرفتت را دقیق‌تر دنبال کن.
          </p>
          <div className="mt-4">
            <BodyMetricDialog
              label="ثبت وزن"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90"
            />
          </div>
        </>
      )}
    </section>
  );
}

function SkillsCard({ skills }: { skills: HomeData["skills"] }) {
  return (
    <section id="skills" className="card min-w-0 p-5">
      <SectionHeader
        eyebrow="کلستنیکس"
        title="مهارت‌ها"
        action={
          <Link
            href="/skills"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand"
          >
            همه
            <ChevronLeft className="size-3.5" />
          </Link>
        }
      />
      {skills.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {skills.slice(0, 3).map((skill) => (
            <li key={skill.id} className="min-w-0">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <p className="truncate text-sm font-bold text-ink">{skill.name}</p>
                <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                  {SKILL_STATUS[skill.status] ?? skill.status}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-muted">
                مرحلهٔ {faNum(skill.currentStage)}
                {skill.bestHoldSeconds != null
                  ? ` · بهترین نگه‌داری ${faNum(skill.bestHoldSeconds)} ثانیه`
                  : skill.bestReps != null
                    ? ` · بهترین تکرار ${faNum(skill.bestReps)}`
                    : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Footprints}
          title="هنوز مهارتی شروع نشده"
          description="مسیر مهارت‌های کلستنیکس را باز کن و از سطح فعلی‌ات شروع کن."
          action={
            <Link
              href="/skills"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-on-brand"
            >
              دیدن مهارت‌ها
            </Link>
          }
        />
      )}
    </section>
  );
}

function QuickAccess({ isCalisthenics }: { isCalisthenics: boolean }) {
  const tiles: { href: string; icon: LucideIcon; label: string; desc: string }[] = [
    { href: "/program", icon: Dumbbell, label: "برنامه تمرینی", desc: "جلسات و اسپلیت هفته" },
    { href: "/exercises", icon: LibraryBig, label: "بانک حرکات", desc: "حرکات با انیمیشن" },
    { href: "/stats", icon: ChartColumn, label: "آمار و پیشرفت", desc: "روند و رکوردها" },
    isCalisthenics
      ? { href: "/skills", icon: Footprints, label: "مهارت‌های کلستنیکس", desc: "مسیر سطح‌به‌سطح" }
      : { href: "/profile", icon: User, label: "پروفایل من", desc: "هدف و اطلاعات بدن" },
  ];

  return (
    <section id="quick-access" className="card min-w-0 p-5">
      <SectionHeader eyebrow="دسترسی سریع" title="میانبرها" />
      <div className="mt-4 grid min-w-0 grid-cols-2 gap-3">
        {tiles.map((tile) => (
          <Link
            key={tile.href}
            href={tile.href}
            className="group min-w-0 rounded-2xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
          >
            <span className="grid size-10 place-items-center rounded-2xl bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-on-brand">
              <tile.icon className="size-5" strokeWidth={2} />
            </span>
            <span className="mt-3 block truncate text-sm font-bold text-ink">
              {tile.label}
            </span>
            <span className="mt-0.5 block text-[11px] leading-4 text-muted">
              {tile.desc}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="mt-4 flex min-w-0 flex-col items-center rounded-2xl border border-dashed border-line bg-surface-2/40 px-4 py-7 text-center">
      <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand">
        <Icon className="size-5" strokeWidth={1.9} />
      </span>
      <p className="mt-3 text-sm font-bold text-ink">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-5 text-muted">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="mx-auto mt-10 max-w-md min-w-0">
      <div className="card flex min-w-0 flex-col items-center px-6 py-10 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Activity className="size-6" />
        </span>
        <h2 className="mt-4 text-lg font-extrabold text-ink">
          ارتباط با سرور برقرار نشد
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">{message}</p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-on-brand"
        >
          تلاش دوباره
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Guest / marketing landing                                           */
/* ------------------------------------------------------------------ */

function GuestHome() {
  const features = [
    {
      icon: Dumbbell,
      title: "برنامهٔ تمرینی هوشمند",
      desc: "اسپلیت هفتگی متناسب با هدف، سطح و تجهیزات تو ساخته می‌شود.",
    },
    {
      icon: LibraryBig,
      title: "بانک حرکات با انیمیشن",
      desc: "هر حرکت با راهنمای اجرا و انیمیشن، برای تمرین دقیق‌تر.",
    },
    {
      icon: ChartColumn,
      title: "رکورد و پیشرفت",
      desc: "ست، تکرار، وزنه و حجم تمرین را ثبت کن و روندت را ببین.",
    },
    {
      icon: Footprints,
      title: "مهارت‌های کلستنیکس",
      desc: "از مبتدی تا مهارت‌های پیشرفته، با مسیر مرحله‌به‌مرحله.",
    },
  ];

  const paths = [
    {
      tag: "بدنسازی",
      title: "قوی‌تر، حجیم‌تر، دقیق‌تر",
      points: ["اسپلیت و برنامهٔ هفتگی", "ثبت وزنه و RIR", "تحلیل حجم عضلات"],
      icon: Dumbbell,
    },
    {
      tag: "کلستنیکس",
      title: "از وزن بدن تا مهارت",
      points: ["بانک حرکات با انیمیشن", "پیش‌نیاز مهارت‌ها", "رکورد تکرار و نگه‌داری"],
      icon: Footprints,
    },
  ];

  return (
    <div className="min-w-0 overflow-x-clip pb-12">
      <GuestHeader />

      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 sm:px-6 lg:px-8">
        {/* Hero */}
        <section className="hero-surface relative mt-2 min-w-0 overflow-hidden rounded-[2.25rem] px-6 py-10 text-white sm:px-10 sm:py-14 lg:px-14 lg:py-16">
          <HeroDecoration />
          <div className="relative min-w-0 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold ring-1 ring-white/20 backdrop-blur">
              <Sparkles className="size-3.5" />
              Fitness Tech · بدنسازی و کلستنیکس
            </span>
            <h1 className="mt-5 text-[2rem] font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
              قوی‌تر از دیروز،
              <br />
              با یک مسیر روشن
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-7 text-white/80 sm:text-base">
              Varzam برنامهٔ تمرینی، ثبت جلسات، رکوردها و پیشرفت تو را در یک
              تجربهٔ مینیمال و حرفه‌ای کنار هم می‌آورد؛ چه در باشگاه، چه با وزن بدن.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/start"
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-extrabold text-[#0b4634] shadow-lg shadow-black/10 transition hover:bg-white/90"
              >
                مسیرت را شروع کن
                <ArrowLeft className="size-4" />
              </Link>
              <Link
                href="#features"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-5 py-3.5 text-sm font-semibold text-white/90 transition hover:bg-white/10"
              >
                امکانات Varzam
              </Link>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="min-w-0 pt-12">
          <div className="min-w-0 max-w-xl">
            <p className="text-[11px] font-semibold text-brand">امکانات</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              همه‌چیز برای تمرین جدی
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              ابزارهایی که یک ورزشکار برای پیگیری و پیشرفت لازم دارد، بدون شلوغی.
            </p>
          </div>
          <div className="mt-6 grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <div key={feature.title} className="card min-w-0 p-5">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand">
                  <feature.icon className="size-5" strokeWidth={2} />
                </span>
                <h3 className="mt-4 text-base font-bold text-ink">
                  {feature.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted">
                  {feature.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Two paths */}
        <section id="paths" className="min-w-0 pt-12">
          <div className="min-w-0 max-w-xl">
            <p className="text-[11px] font-semibold text-brand">دو مسیر</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              سبک خودت را انتخاب کن
            </h2>
          </div>
          <div className="mt-6 grid min-w-0 gap-4 lg:grid-cols-2">
            {paths.map((path) => (
              <div key={path.tag} className="card min-w-0 overflow-hidden p-6">
                <div className="flex min-w-0 items-center justify-between">
                  <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
                    {path.tag}
                  </span>
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-on-brand">
                    <path.icon className="size-5" strokeWidth={2} />
                  </span>
                </div>
                <h3 className="mt-4 text-xl font-extrabold text-ink">
                  {path.title}
                </h3>
                <ul className="mt-4 space-y-2">
                  {path.points.map((point) => (
                    <li
                      key={point}
                      className="flex min-w-0 items-center gap-2 text-sm text-muted"
                    >
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                      <span className="truncate">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Closing CTA */}
        <section className="mt-12 min-w-0 overflow-hidden rounded-[2rem] border border-line bg-surface p-8 text-center sm:p-12">
          <p className="text-[11px] font-semibold text-brand">آماده‌ای؟</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            امروز اولین قدم را بردار
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
            حساب بساز، برنامه‌ات را دریافت کن و پیشرفتت را از همین امروز ثبت کن.
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3.5 text-sm font-extrabold text-on-brand transition-opacity hover:opacity-90"
            >
              شروع رایگان
              <ArrowLeft className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <div className="mt-12">
        <SiteFooter />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Loading skeleton                                                    */
/* ------------------------------------------------------------------ */

function HomeSkeleton() {
  return (
    <div className="min-w-0 overflow-x-clip pb-28 lg:pb-12">
      <header className="min-w-0 border-b border-line/70">
        <div className="mx-auto flex h-16 w-full max-w-6xl min-w-0 items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="size-10 shrink-0 animate-pulse rounded-2xl bg-surface-2" />
            <div className="h-4 w-24 animate-pulse rounded-full bg-surface-2" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="size-10 animate-pulse rounded-full bg-surface-2" />
            <div className="size-10 animate-pulse rounded-full bg-surface-2" />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="h-64 animate-pulse rounded-[2rem] bg-surface-2 lg:h-72" />
        <div className="mt-5 grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-28 animate-pulse rounded-[1.5rem] border border-line bg-surface"
            />
          ))}
        </div>
        <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-12">
          <div className="h-52 animate-pulse rounded-[1.5rem] border border-line bg-surface lg:col-span-7" />
          <div className="h-52 animate-pulse rounded-[1.5rem] border border-line bg-surface lg:col-span-5" />
        </div>
      </main>
    </div>
  );
}
