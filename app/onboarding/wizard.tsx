"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Dumbbell,
  Flame,
  Footprints,
  Home,
  Info,
  Layers,
  ListChecks,
  Loader2,
  Pencil,
  Shuffle,
  Sparkles,
  Trophy,
  User,
  Users,
  Zap,
  HeartPulse,
  ShieldAlert,
  ShieldCheck,
  Trees,
  type LucideIcon,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandLogo } from "@/components/brand-logo";
import { GenerationProgressOverlay } from "@/components/generation-ui";
import { faNum, toEnglishDigits } from "@/lib/format";
import type {
  ActivityLevel,
  EquipmentType,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  PainArea,
  SplitType,
  TrainingLocation,
  TrainingType,
} from "@prisma/client";
import type { OnboardingAnswers, BodyType } from "@/lib/onboarding";
import {
  saveOnboardingStep,
  requestOnboardingOtp,
  verifyOnboardingOtpCode,
  verifyOnboardingOtpAndSetPassword,
  completeOnboarding,
} from "./actions";

const LAST_STEP = 19;
const REVIEW_STEP = LAST_STEP - 1;

type Opt<T extends string> = { value: T; label: string; desc?: string; icon: LucideIcon };

const TRAINING_OPTIONS: Opt<TrainingType>[] = [
  { value: "BODYBUILDING", label: "بدنسازی", desc: "وزنه، دستگاه و تجهیزات باشگاه برای عضله‌سازی هدفمند", icon: Dumbbell },
  { value: "CALISTHENICS", label: "کلستنیکس", desc: "تمرین با وزن بدن و مهارت‌های پیشرفته", icon: User },
];

const GOAL_OPTIONS: Opt<FitnessGoal>[] = [
  { value: "MUSCLE_GAIN", label: "عضله‌سازی", desc: "افزایش حجم و توده عضلانی", icon: Dumbbell },
  { value: "FAT_LOSS", label: "چربی‌سوزی", desc: "کاهش چربی و تناسب اندام", icon: Flame },
  { value: "STRENGTH", label: "افزایش قدرت", desc: "قوی‌تر شدن در حرکات اصلی", icon: Zap },
  { value: "GENERAL_FITNESS", label: "سلامتی و آمادگی", desc: "بدنی سالم و پرانرژی", icon: HeartPulse },
  { value: "ENDURANCE", label: "افزایش استقامت", desc: "تحمل بیشتر در تمرین", icon: Activity },
  { value: "PERFORMANCE", label: "عملکرد ورزشی", desc: "بهبود عملکرد در رشته ورزشی", icon: Trophy },
];

const GENDER_OPTIONS: Opt<Gender>[] = [
  { value: "MALE", label: "مرد", icon: User },
  { value: "FEMALE", label: "زن", icon: Users },
];

type BodyTypeOption = {
  value: BodyType;
  image: string;
  title: string;
  desc: string;
};

const BODY_TYPE_OPTIONS: BodyTypeOption[] = [
  {
    value: "ECTOMORPH",
    image: "-ectomorph",
    title: "لاغر و کشیده",
    desc: "معمولاً اندام لاغرتر و ظریف‌تری دارم. حتی وقتی زیاد غذا می‌خورم، به‌سختی وزن اضافه می‌کنم و عضله‌سازی برام کمی زمان‌بره.",
  },
  {
    value: "MESOMORPH",
    image: "-mesomorph",
    title: "عضلانی و متناسب",
    desc: "معمولاً بدنم فرم عضلانی و متناسب‌تری داره. نسبتاً راحت‌تر عضله می‌سازم و با تمرین منظم می‌تونم تغییرات خوبی در بدنم ایجاد کنم.",
  },
  {
    value: "ENDOMORPH",
    image: "-endomorph",
    title: "درشت و مستعد افزایش وزن",
    desc: "معمولاً بدنم راحت‌تر وزن اضافه می‌کنه و ممکنه چربی بیشتری ذخیره کنم. برای حفظ تناسب اندام، تغذیه و فعالیت منظم برام اهمیت بیشتری داره.",
  },
];

const EXPERIENCE_OPTIONS: Opt<ExperienceLevel>[] = [
  { value: "BEGINNER", label: "مبتدی", desc: "تازه شروع کرده‌ام", icon: Sparkles },
  { value: "INTERMEDIATE", label: "متوسط", desc: "چند ماه تا چند سال سابقه", icon: Layers },
  { value: "ADVANCED", label: "پیشرفته", desc: "سابقه طولانی و منظم", icon: Trophy },
];

const LOCATION_OPTIONS: Opt<TrainingLocation>[] = [
  { value: "GYM", label: "باشگاه", icon: Building2 },
  { value: "HOME", label: "خانه", icon: Home },
  { value: "OUTDOOR", label: "فضای باز", icon: Trees },
  { value: "MIXED", label: "ترکیبی", icon: Shuffle },
];

const EQUIPMENT_OPTIONS: { value: EquipmentType; label: string }[] = [
  { value: "BODYWEIGHT", label: "وزن بدن" },
  { value: "DUMBBELL", label: "دمبل" },
  { value: "BARBELL", label: "هالتر و صفحه وزنه" },
  { value: "CABLE", label: "دستگاه سیم‌کش" },
  { value: "MACHINE", label: "دستگاه بدنسازی" },
  { value: "SMITH_MACHINE", label: "اسمیت" },
  { value: "BENCH_FLAT", label: "نیمکت صاف" },
  { value: "BENCH_ADJUSTABLE", label: "نیمکت شیب‌دار" },
  { value: "PULL_UP_BAR", label: "بارفیکس" },
  { value: "PARALLEL_BARS", label: "پارالل" },
  { value: "RINGS", label: "رینگ" },
  { value: "RESISTANCE_BAND", label: "کش مقاومتی / جای اتصال کش" },
  { value: "KETTLEBELL", label: "کتل‌بل" },
  { value: "BOX", label: "جعبه یا پله" },
  { value: "WEIGHTED_BELT", label: "وزنه اضافه (کمربند)" },
  { value: "MAT", label: "مت" },
];

const OBSTACLE_OPTIONS = [
  "کمبود زمان",
  "نداشتن برنامه مشخص",
  "نداشتن انگیزه",
  "آسیب‌دیدگی",
  "نداشتن تجهیزات",
  "نداشتن دانش کافی",
  "سایر موارد",
];

const DAY_LABELS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

const SPLIT_BB: Opt<SplitType>[] = [
  { value: "AUTO", label: "انتخاب خودکار", desc: "ورزام بهترین ساختار را برمی‌گزیند", icon: Sparkles },
  { value: "FULL_BODY", label: "تمام بدن", desc: "هر جلسه کل بدن", icon: Users },
  { value: "UPPER_LOWER", label: "بالا / پایین", desc: "تفکیک اندام بالا و پایین", icon: Layers },
  { value: "PUSH_PULL_LEGS", label: "فشار / کشش / پا", desc: "سه‌گانه کلاسیک", icon: Shuffle },
  { value: "BRO_SPLIT", label: "تفکیکی", desc: "هر جلسه یک عضله", icon: Dumbbell },
];

const SPLIT_CALI: Opt<SplitType>[] = [
  { value: "AUTO", label: "انتخاب خودکار", desc: "ورزام بهترین ساختار را برمی‌گزیند", icon: Sparkles },
  { value: "FULL_BODY", label: "تمام بدن", desc: "هر جلسه کل بدن", icon: Users },
  { value: "PUSH_PULL_LEGS", label: "فشار / کشش / پا", desc: "سه‌گانه کلاسیک", icon: Shuffle },
  { value: "SKILL_BASED", label: "مهارت‌محور", desc: "تمرکز روی مهارت‌ها و پیشرفت", icon: Trophy },
];

const CARDIO_TYPE_OPTIONS = ["پیاده‌روی", "دویدن", "دوچرخه", "شنا", "سایر"];

const ACTIVITY_OPTIONS: Opt<ActivityLevel>[] = [
  { value: "SEDENTARY", label: "کم‌تحرک", desc: "بیشتر وقت نشسته", icon: Home },
  { value: "LIGHT", label: "فعالیت سبک", desc: "کمی پیاده‌روی روزانه", icon: Footprints },
  { value: "MODERATE", label: "فعالیت متوسط", desc: "تحرک منظم در روز", icon: Activity },
  { value: "HIGH", label: "فعالیت زیاد", desc: "شغل پرتحرک یا فعالیت بالا", icon: Zap },
];

const MUSCLE_FRONT: { value: MuscleGroup; label: string }[] = [
  { value: "CHEST", label: "سینه" },
  { value: "SHOULDERS", label: "سرشانه" },
  { value: "BICEPS", label: "جلو بازو" },
  { value: "TRICEPS", label: "پشت بازو" },
  { value: "FOREARMS", label: "ساعد" },
  { value: "ABS", label: "شکم" },
  { value: "OBLIQUES", label: "پهلو" },
  { value: "QUADRICEPS", label: "چهارسر ران" },
  { value: "CALVES", label: "ساق پا" },
];

const MUSCLE_BACK: { value: MuscleGroup; label: string }[] = [
  { value: "BACK", label: "پشت" },
  { value: "LATS", label: "زیربغل" },
  { value: "TRAPS", label: "کول" },
  { value: "LOWER_BACK", label: "کمر" },
  { value: "GLUTES", label: "باسن" },
  { value: "HAMSTRINGS", label: "همسترینگ" },
  { value: "CALVES", label: "ساق پا" },
];

const PAIN_OPTIONS: { value: PainArea; label: string }[] = [
  { value: "NECK", label: "گردن" },
  { value: "SHOULDER", label: "شانه" },
  { value: "ELBOW", label: "آرنج" },
  { value: "WRIST", label: "مچ دست" },
  { value: "UPPER_BACK", label: "پشت" },
  { value: "LOWER_BACK", label: "کمر" },
  { value: "HIP", label: "لگن" },
  { value: "KNEE", label: "زانو" },
  { value: "ANKLE", label: "مچ پا" },
  { value: "FOOT", label: "کف پا" },
  { value: "CHEST", label: "سینه" },
  { value: "OTHER", label: "سایر" },
];

const GOAL_LABEL: Record<string, string> = Object.fromEntries(GOAL_OPTIONS.map((o) => [o.value, o.label]));
const TYPE_LABEL: Record<string, string> = Object.fromEntries(TRAINING_OPTIONS.map((o) => [o.value, o.label]));
const LEVEL_LABEL: Record<string, string> = Object.fromEntries(EXPERIENCE_OPTIONS.map((o) => [o.value, o.label]));
const LOC_LABEL: Record<string, string> = Object.fromEntries(LOCATION_OPTIONS.map((o) => [o.value, o.label]));
const SPLIT_LABEL: Record<string, string> = Object.fromEntries([...SPLIT_BB, ...SPLIT_CALI].map((o) => [o.value, o.label]));
const ACT_LABEL: Record<string, string> = Object.fromEntries(ACTIVITY_OPTIONS.map((o) => [o.value, o.label]));
const GENDER_LABEL: Record<string, string> = Object.fromEntries(GENDER_OPTIONS.map((o) => [o.value, o.label]));
const BODY_TYPE_LABEL: Record<string, string> = Object.fromEntries(BODY_TYPE_OPTIONS.map((o) => [o.value, o.title]));
const MUSCLE_LABEL: Record<string, string> = Object.fromEntries([...MUSCLE_FRONT, ...MUSCLE_BACK].map((o) => [o.value, o.label]));
const PAIN_LABEL: Record<string, string> = Object.fromEntries(PAIN_OPTIONS.map((o) => [o.value, o.label]));

function validateStep(step: number, a: OnboardingAnswers): string | null {
  switch (step) {
    case 1:
      return a.trainingType ? null : "نوع تمرینت را انتخاب کن.";
    case 2:
      return a.goal ? null : "هدف اصلی‌ات را انتخاب کن.";
    case 3:
      return a.gender ? null : "جنسیت را انتخاب کن.";
    case 4:
      return a.bodyType ? null : "نزدیک‌ترین تیپ بدنی را انتخاب کن.";
    case 5:
      return a.age !== undefined ? null : "سن را وارد کن.";
    case 6:
      return a.experienceLevel ? null : "سطح تجربه را انتخاب کن.";
    case 7:
      return a.heightCm !== undefined ? null : "قد را وارد کن.";
    case 8:
      return a.currentWeightKg !== undefined ? null : "وزن فعلی را وارد کن.";
    case 9:
      return a.trainedBefore === undefined ? "به این سؤال پاسخ بده." : null;
    case 10:
      return a.location ? null : "محل تمرینت را انتخاب کن.";
    case 11:
      if (a.sessionsPerWeek === undefined) return "تعداد جلسات در هفته را مشخص کن.";
      if (!a.trainingDays?.length) return "حداقل یک روز تمرین انتخاب کن.";
      if (a.sessionDurationMin === undefined) return "مدت هر جلسه را انتخاب کن.";
      return null;
    case 12:
      return a.splitType ? null : "ساختار برنامه را انتخاب کن.";
    case 14:
      if (a.hasInjury === undefined) return "به سؤال آسیب‌دیدگی پاسخ بده.";
      if (a.hasInjury && !a.injuries?.length) return "ناحیه آسیب را انتخاب کن.";
      return null;
    case 16:
      return a.activityLevel ? null : "سطح فعالیت روزانه را انتخاب کن.";
    case 17:
      return a.programDelivery ? null : "روش دریافت برنامه را انتخاب کن.";
    default:
      return null;
  }
}

export function OnboardingWizard({
  initialLastStep,
  initialAnswers,
  hasPhone,
}: {
  initialLastStep: number;
  initialAnswers: OnboardingAnswers;
  hasPhone: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState(() => Math.min(LAST_STEP, Math.max(1, initialLastStep || 1)));
  const [answers, setAnswers] = useState<OnboardingAnswers>(initialAnswers);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initialAnswers));
  const [returnStep, setReturnStep] = useState<number | null>(null);

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [otpPending, setOtpPending] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [authed] = useState(hasPhone);

  function patch(p: Partial<OnboardingAnswers>) {
    setAnswers((prev) => ({ ...prev, ...p }));
    setError(null);
  }

  async function persist(stepToSave: number): Promise<boolean> {
    const res = await saveOnboardingStep(answers, stepToSave);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    return true;
  }

  async function goNext() {
    const message = validateStep(step, answers);
    if (message) {
      setError(message);
      return;
    }

    const snapshot = JSON.stringify(answers);
    if (snapshot !== baseline) {
      setSaving(true);
      setError(null);
      const ok = await persist(step);
      setSaving(false);
      if (!ok) return;
      setBaseline(snapshot);
    }

    if (returnStep !== null) {
      setStep(returnStep);
      setReturnStep(null);
    } else {
      setStep((s) => Math.min(LAST_STEP, s + 1));
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goBack() {
    setError(null);
    setReturnStep(null);
    setStep((s) => Math.max(1, s - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function sendCode() {
    setOtpPending(true);
    setError(null);
    setOtpVerified(false);
    const res = await requestOnboardingOtp(phone);
    setOtpPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOtpSent(true);
    setDevCode(res.devCode ?? null);
  }

  async function verifyCode() {
    setVerifyingCode(true);
    setError(null);
    const res = await verifyOnboardingOtpCode({ phone, code });
    setVerifyingCode(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOtpVerified(true);
  }

  async function finishAuth() {
    setVerifying(true);
    setError(null);
    const saved = await persist(LAST_STEP);
    if (!saved) {
      setVerifying(false);
      return;
    }
    const res = await verifyOnboardingOtpAndSetPassword({ phone, code, password, confirm });
    if (!res.ok) {
      setError(res.error);
      setVerifying(false);
      return;
    }
    if (res.alreadyOnboarded) {
      router.push("/");
      return;
    }
    // Password set — now generate the program behind the staged overlay.
    setGenerating(true);
    const done = await completeOnboarding();
    if (!done.ok) {
      setGenerating(false);
      setVerifying(false);
      setError(done.error);
      return;
    }
    router.push("/onboarding/result");
  }

  async function finishExisting() {
    setVerifying(true);
    setError(null);
    setGenerating(true);
    const done = await completeOnboarding();
    if (!done.ok) {
      setGenerating(false);
      setVerifying(false);
      setError(done.error);
      return;
    }
    router.push("/onboarding/result");
  }

  const progress = Math.round((step / LAST_STEP) * 100);

  return (
    <main className="relative min-h-dvh bg-canvas pb-32">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-72 w-[34rem] rounded-full bg-brand/10 blur-3xl" />

      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-2xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo size={36} rounded="rounded-xl" />
            <span className="text-lg font-extrabold tracking-tight text-ink">Varzam</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted">
              مرحله {faNum(step)} از {faNum(LAST_STEP)}
            </span>
            <ThemeToggle />
          </div>
        </div>
        <div className="h-1 w-full bg-surface-2">
          <div className="h-full rounded-e-full bg-brand transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
      </header>

      <div className="relative mx-auto w-full max-w-2xl px-4 pt-7 sm:px-6">
        {step === 1 && (
          <StepShell eyebrow="شروع مسیر" title="می‌خوای چه نوع تمرینی انجام بدی؟" subtitle="این انتخاب تجربه‌ات را در همه‌جا شخصی‌سازی می‌کند.">
            <div className="grid gap-3 sm:grid-cols-2">
              {TRAINING_OPTIONS.map((o) => (
                <OptionCard key={o.value} icon={o.icon} title={o.label} desc={o.desc} selected={answers.trainingType === o.value} onClick={() => patch({ trainingType: o.value })} />
              ))}
            </div>
          </StepShell>
        )}

        {step === 2 && (
          <StepShell eyebrow="هدف" title="هدف اصلی تو از تمرین چیه؟" subtitle="یک هدف اصلی انتخاب کن؛ بعداً می‌توانی اهداف فرعی هم اضافه کنی.">
            <div className="grid gap-3 sm:grid-cols-2">
              {GOAL_OPTIONS.map((o) => (
                <OptionCard key={o.value} icon={o.icon} title={o.label} desc={o.desc} selected={answers.goal === o.value} onClick={() => patch({ goal: o.value })} />
              ))}
            </div>
            <div className="mt-5">
              <Label>اهداف فرعی (اختیاری)</Label>
              <div className="flex flex-wrap gap-2">
                {GOAL_OPTIONS.filter((o) => o.value !== answers.goal).map((o) => (
                  <Chip key={o.value} selected={answers.secondaryGoals?.includes(o.value) ?? false} onClick={() => patch({ secondaryGoals: toggle(answers.secondaryGoals, o.value) })}>
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>
          </StepShell>
        )}

        {step === 3 && (
          <StepShell eyebrow="درباره تو" title="جنسیت" subtitle="برای تنظیم دقیق‌تر برنامه.">
            <div className="grid grid-cols-2 gap-3">
              {GENDER_OPTIONS.map((o) => (
                <OptionCard key={o.value} icon={o.icon} title={o.label} selected={answers.gender === o.value} onClick={() => patch({ gender: o.value })} />
              ))}
            </div>
          </StepShell>
        )}

        {step === 4 && (
          <BodyTypeStep
            gender={answers.gender === "FEMALE" ? "FEMALE" : "MALE"}
            selected={answers.bodyType}
            onSelect={(value) => patch({ bodyType: value })}
          />
        )}

        {step === 5 && (
          <StepShell eyebrow="درباره تو" title="چند سالته؟" subtitle="سن برای تخمین شدت و ریکاوری استفاده می‌شود.">
            <NumberField label="سن" value={answers.age} onChange={(v) => patch({ age: v })} placeholder="۲۵" suffix="سال" min={10} max={100} />
          </StepShell>
        )}

        {step === 6 && (
          <StepShell eyebrow="درباره تو" title="سطح تجربه تمرینی‌ات" subtitle="صادقانه انتخاب کن تا برنامه متناسب باشد.">
            <div className="grid gap-2">
              {EXPERIENCE_OPTIONS.map((o) => (
                <OptionCard key={o.value} compact icon={o.icon} title={o.label} desc={o.desc} selected={answers.experienceLevel === o.value} onClick={() => patch({ experienceLevel: o.value })} />
              ))}
            </div>
          </StepShell>
        )}

        {step === 7 && (
          <StepShell eyebrow="درباره تو" title="قدت چقدره؟" subtitle="به سانتی‌متر.">
            <NumberField label="قد" value={answers.heightCm} onChange={(v) => patch({ heightCm: v })} placeholder="۱۷۵" suffix="سانتی‌متر" min={90} max={250} />
          </StepShell>
        )}

        {step === 8 && (
          <StepShell eyebrow="درباره تو" title="وزنت چقدره؟" subtitle="وزن فعلی و در صورت تمایل وزن هدف.">
            <div className="grid gap-3">
              <NumberField label="وزن فعلی" value={answers.currentWeightKg} onChange={(v) => patch({ currentWeightKg: v })} placeholder="۷۵" suffix="کیلوگرم" step={0.1} min={25} max={400} />
              <NumberField label="وزن هدف (اختیاری)" value={answers.targetWeightKg} onChange={(v) => patch({ targetWeightKg: v })} placeholder="۷۰" suffix="کیلوگرم" step={0.1} min={25} max={400} />
            </div>
          </StepShell>
        )}

        {step === 9 && (
          <StepShell eyebrow="سابقه تمرین" title="وضعیت تمرینی فعلی‌ات" subtitle="تا برنامه را با شرایط واقعی تو هماهنگ کنیم.">
            <div>
              <Label>آیا قبلاً تمرین کرده‌ای؟</Label>
              <div className="grid grid-cols-2 gap-2">
                <OptionCard compact icon={CheckCircle2} title="بله، تمرین کرده‌ام" selected={answers.trainedBefore === true} onClick={() => patch({ trainedBefore: true })} />
                <OptionCard compact icon={Sparkles} title="تازه شروع می‌کنم" selected={answers.trainedBefore === false} onClick={() => patch({ trainedBefore: false })} />
              </div>
            </div>
            {answers.trainedBefore ? (
              <NumberField label="چه مدت سابقه تمرین داری؟" value={answers.trainingHistoryMonths} onChange={(v) => patch({ trainingHistoryMonths: v })} placeholder="۱۲" suffix="ماه" min={0} max={600} />
            ) : null}
            <div>
              <Label>الان چند روز در هفته تمرین می‌کنی؟</Label>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <Chip key={d} selected={answers.currentDaysPerWeek === d} onClick={() => patch({ currentDaysPerWeek: d })}>
                    {d === 0 ? "تمرین نمی‌کنم" : `${faNum(d)} روز`}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>بیشترین مانع پیشرفتت چیه؟ (چند گزینه)</Label>
              <div className="flex flex-wrap gap-2">
                {OBSTACLE_OPTIONS.map((label) => (
                  <Chip key={label} selected={answers.obstacles?.includes(label) ?? false} onClick={() => patch({ obstacles: toggle(answers.obstacles, label) })}>
                    {label}
                  </Chip>
                ))}
              </div>
            </div>
          </StepShell>
        )}

        {step === 10 && (
          <StepShell eyebrow="مکان تمرین" title="کجا تمرین می‌کنی؟" subtitle="تجهیزات موجودت را انتخاب کن تا حرکات مناسب پیشنهاد شود.">
            <div className="grid grid-cols-2 gap-2">
              {LOCATION_OPTIONS.map((o) => (
                <OptionCard key={o.value} compact icon={o.icon} title={o.label} selected={answers.location === o.value} onClick={() => patch({ location: o.value })} />
              ))}
            </div>
            <div>
              <Label>تجهیزات در دسترس</Label>
              <div className="flex flex-wrap gap-2">
                {(answers.trainingType === "CALISTHENICS"
                  ? EQUIPMENT_OPTIONS.filter((e) => ["BODYWEIGHT", "PULL_UP_BAR", "PARALLEL_BARS", "RINGS", "RESISTANCE_BAND", "BOX", "MAT", "WEIGHTED_BELT"].includes(e.value))
                  : EQUIPMENT_OPTIONS
                ).map((e) => (
                  <Chip key={e.value} selected={answers.equipment?.includes(e.value) ?? false} onClick={() => patch({ equipment: toggle(answers.equipment, e.value) })}>
                    {e.label}
                  </Chip>
                ))}
              </div>
            </div>
          </StepShell>
        )}

        {step === 11 && (
          <StepShell eyebrow="برنامه هفتگی" title="هفته‌ات را چطور می‌چینی؟" subtitle="تعداد جلسات، روزها و مدت هر جلسه.">
            <div>
              <Label>تعداد جلسات در هفته</Label>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <Chip key={n} selected={answers.sessionsPerWeek === n} onClick={() => patch({ sessionsPerWeek: n })}>
                    {faNum(n)} جلسه
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>روزهای تمرین</Label>
              <div className="flex flex-wrap gap-2">
                {DAY_LABELS.map((label, index) => (
                  <Chip key={label} selected={answers.trainingDays?.includes(index) ?? false} onClick={() => patch({ trainingDays: toggle(answers.trainingDays, index) })}>
                    {label}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>مدت هر جلسه</Label>
              <div className="flex flex-wrap gap-2">
                {[30, 45, 60, 75, 90].map((m) => (
                  <Chip key={m} selected={answers.sessionDurationMin === m} onClick={() => patch({ sessionDurationMin: m })}>
                    {faNum(m)} دقیقه
                  </Chip>
                ))}
              </div>
            </div>
          </StepShell>
        )}

        {step === 12 && (
          <StepShell eyebrow="ساختار برنامه" title="برنامه‌ات چطور تقسیم شود؟" subtitle="می‌توانی انتخاب را به ورزام بسپاری.">
            <div className="grid gap-2">
              {(answers.trainingType === "CALISTHENICS" ? SPLIT_CALI : SPLIT_BB).map((o) => (
                <OptionCard key={o.value} compact icon={o.icon} title={o.label} desc={o.desc} selected={answers.splitType === o.value} onClick={() => patch({ splitType: o.value })} />
              ))}
            </div>
          </StepShell>
        )}

        {step === 13 && (
          <StepShell eyebrow="هوازی" title="وضعیت تمرین هوازی" subtitle="این بخش اختیاری است.">
            <div>
              <Label>چند روز در هفته هوازی انجام می‌دهی؟</Label>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3].map((d) => (
                  <Chip key={d} selected={answers.cardioDays === d} onClick={() => patch({ cardioDays: d })}>
                    {d === 0 ? "انجام نمی‌دهم" : d === 3 ? "۳ روز یا بیشتر" : `${faNum(d)} روز`}
                  </Chip>
                ))}
              </div>
            </div>
            {(answers.cardioDays ?? 0) > 0 ? (
              <div>
                <Label>نوع فعالیت هوازی</Label>
                <div className="flex flex-wrap gap-2">
                  {CARDIO_TYPE_OPTIONS.map((label) => (
                    <Chip key={label} selected={answers.cardioTypes?.includes(label) ?? false} onClick={() => patch({ cardioTypes: toggle(answers.cardioTypes, label) })}>
                      {label}
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}
          </StepShell>
        )}

        {step === 14 && (
          <StepShell eyebrow="سلامت" title="آسیب‌دیدگی و محدودیت‌ها" subtitle="برای تمرین ایمن. این اطلاعات جایگزین نظر پزشک نیست.">
            <div>
              <Label>آیا آسیب‌دیدگی یا درد فعلی داری؟</Label>
              <div className="grid grid-cols-2 gap-2">
                <OptionCard compact icon={ShieldAlert} title="بله" selected={answers.hasInjury === true} onClick={() => patch({ hasInjury: true })} />
                <OptionCard compact icon={ShieldCheck} title="خیر" selected={answers.hasInjury === false} onClick={() => patch({ hasInjury: false, injuries: [] })} />
              </div>
            </div>
            {answers.hasInjury ? (
              <div>
                <Label>کدام نواحی؟ (چند گزینه)</Label>
                <div className="flex flex-wrap gap-2">
                  {PAIN_OPTIONS.map((p) => {
                    const active = answers.injuries?.some((i) => i.area === p.value) ?? false;
                    return (
                      <Chip key={p.value} selected={active} onClick={() => patch({ injuries: toggleInjury(answers.injuries, p.value) })}>
                        {p.label}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label>غربالگری ایمنی</Label>
              <YesNoRow label="بیماری قلبی دارم" value={answers.medical?.heartCondition} onChange={(v) => patch({ medical: { ...answers.medical, heartCondition: v } })} />
              <YesNoRow label="سابقه درد قفسه سینه هنگام فعالیت" value={answers.medical?.chestPain} onChange={(v) => patch({ medical: { ...answers.medical, chestPain: v } })} />
              <YesNoRow label="پزشک محدودیت تمرینی داده است" value={answers.medical?.doctorRestriction} onChange={(v) => patch({ medical: { ...answers.medical, doctorRestriction: v } })} />
            </div>
            {answers.medical?.heartCondition || answers.medical?.chestPain || answers.medical?.doctorRestriction ? (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-300/60 bg-amber-50 p-3 text-xs leading-6 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>پیش از شروع تمرین سنگین، با یک متخصص سلامت مشورت کن. ورزام ابزار تشخیص پزشکی نیست.</span>
              </div>
            ) : null}
          </StepShell>
        )}

        {step === 15 && (
          <MuscleStep
            gender={answers.gender === "FEMALE" ? "FEMALE" : "MALE"}
            selected={answers.muscleFocus}
            onToggle={(m) => patch({ muscleFocus: toggle(answers.muscleFocus, m) })}
          />
        )}

        {step === 16 && (
          <StepShell eyebrow="فعالیت روزانه" title="سطح فعالیت خارج از تمرین" subtitle="برای تخمین نیاز روزانه و شدت برنامه.">
            <div className="grid gap-2">
              {ACTIVITY_OPTIONS.map((o) => (
                <OptionCard key={o.value} compact icon={o.icon} title={o.label} desc={o.desc} selected={answers.activityLevel === o.value} onClick={() => patch({ activityLevel: o.value })} />
              ))}
            </div>
          </StepShell>
        )}

        {step === 17 && (
          <StepShell eyebrow="دریافت برنامه" title="چطور می‌خوای برنامه‌ات رو شروع کنی؟" subtitle="بعداً هم می‌توانی برنامه شخصی وارد کنی.">
            <div className="grid gap-2">
              <OptionCard icon={Sparkles} title="ساخت برنامه اختصاصی" desc="ورزام براساس پاسخ‌هایت برنامه می‌سازد." selected={answers.programDelivery === "AUTO"} onClick={() => patch({ programDelivery: "AUTO" })} />
              <OptionCard icon={ListChecks} title="وارد کردن برنامه شخصی" desc="برنامه خودت را وارد و مدیریت کن." selected={answers.programDelivery === "MANUAL"} onClick={() => patch({ programDelivery: "MANUAL" })} />
            </div>
          </StepShell>
        )}

        {step === 18 && (
          <ReviewStep
            answers={answers}
            onEdit={(s) => {
              setReturnStep(REVIEW_STEP);
              setStep(s);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}

        {step === 19 && (
          <StepShell eyebrow="تکمیل حساب" title={authed ? "حساب شما تأیید شده است" : "احراز هویت با شماره موبایل"} subtitle={authed ? "برای پایان، ثبت‌نام را کامل کن." : "کد تأیید برایت پیامک می‌شود، سپس یک رمز ثابت تعیین کن."}>
            {authed ? (
              <div className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-brand">
                  <ShieldCheck className="size-5" />
                  شماره موبایل تأیید شد
                </div>
                <p className="mt-1 text-xs leading-6 text-muted">
                  اطلاعاتت ذخیره شده است. با تکمیل ثبت‌نام، پروفایل و داشبوردت فعال می‌شود.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <Label>شماره موبایل</Label>
                  <div className="flex gap-2">
                    <input
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setOtpVerified(false);
                      }}
                      type="tel"
                      inputMode="numeric"
                      dir="ltr"
                      placeholder="09xxxxxxxxx"
                      className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-start text-ink outline-none focus:border-brand focus:bg-surface"
                    />
                    <button type="button" onClick={sendCode} disabled={otpPending || !phone} className="shrink-0 rounded-2xl bg-surface-2 px-4 py-3 text-sm font-bold text-brand transition hover:bg-brand-soft disabled:opacity-50">
                      {otpPending ? <Loader2 className="size-4 animate-spin" /> : otpSent ? "ارسال مجدد" : "دریافت کد"}
                    </button>
                  </div>
                  {devCode ? (
                    <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand">
                      <Info className="size-3.5" /> حالت توسعه — کد: <span className="tnum">{devCode}</span>
                    </p>
                  ) : null}
                </div>
                {otpSent ? (
                  <div>
                    <Label>کد تأیید</Label>
                    <div className="flex gap-2">
                      <input
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value);
                          setOtpVerified(false);
                        }}
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        maxLength={6}
                        placeholder="------"
                        disabled={otpVerified}
                        className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-center text-lg tracking-[0.4em] text-ink outline-none focus:border-brand focus:bg-surface disabled:opacity-70"
                      />
                      {otpVerified ? (
                        <span className="flex shrink-0 items-center gap-1 rounded-2xl bg-brand-soft px-3 text-sm font-bold text-brand">
                          <Check className="size-4" /> تأیید
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={verifyCode}
                          disabled={verifyingCode || code.replace(/\D/g, "").length < 4}
                          className="shrink-0 rounded-2xl bg-surface-2 px-4 py-3 text-sm font-bold text-brand transition hover:bg-brand-soft disabled:opacity-50"
                        >
                          {verifyingCode ? <Loader2 className="size-4 animate-spin" /> : "تایید کد"}
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
                {otpVerified ? (
                  <div className="space-y-4 rounded-2xl border border-brand/30 bg-brand-soft/40 p-4">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-brand">
                      <ShieldCheck className="size-4" /> حالا رمز عبور هم انتخاب کن
                    </p>
                    <div>
                      <Label>رمز عبور جدید</Label>
                      <input
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        type="password"
                        dir="ltr"
                        placeholder="حداقل ۸ کاراکتر، حرف و عدد"
                        className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-start text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <Label>تکرار رمز عبور</Label>
                      <input
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                        type="password"
                        dir="ltr"
                        placeholder="••••••••"
                        className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-start text-ink outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs leading-6 text-muted">
                    ابتدا شمارهٔ موبایل را با کد پیامکی تأیید کن؛ سپس رمز عبور را تعیین می‌کنی.
                  </p>
                )}
              </div>
            )}
          </StepShell>
        )}

        {error ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        ) : null}
      </div>

      {generating ? <GenerationProgressOverlay /> : null}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/90 backdrop-blur-lg">
        <div className="pb-safe mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {step > 1 ? (
            <button type="button" onClick={goBack} className="flex items-center gap-1.5 rounded-2xl px-4 py-3 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-ink">
              <ArrowRight className="size-4" />
              قبلی
            </button>
          ) : (
            <span />
          )}

          {step < LAST_STEP ? (
            <button type="button" onClick={goNext} disabled={saving} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60 sm:flex-none">
              {saving ? <Loader2 className="size-4 animate-spin" /> : <ArrowLeft className="size-4" />}
              {saving ? "در حال ذخیره…" : returnStep !== null ? "ذخیره و بازگشت به مرور" : "ادامه"}
            </button>
          ) : authed ? (
            <button type="button" onClick={finishExisting} disabled={verifying} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60 sm:flex-none">
              {verifying ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              تکمیل ثبت‌نام
            </button>
          ) : (
            <button type="button" onClick={finishAuth} disabled={verifying || !otpVerified} className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60 sm:flex-none">
              {verifying ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              تأیید و تکمیل
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

/* ------------------------------- helpers ------------------------------- */

function toggle<T>(list: T[] | undefined, value: T): T[] {
  const arr = list ?? [];
  return arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];
}

function toggleInjury(
  list: { area: PainArea; description?: string }[] | undefined,
  area: PainArea,
) {
  const arr = list ?? [];
  return arr.some((i) => i.area === area)
    ? arr.filter((i) => i.area !== area)
    : [...arr, { area }];
}

function StepShell({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <p className="text-[11px] font-bold tracking-wide text-brand">{eyebrow}</p>
        <h1 className="mt-1 text-xl font-extrabold leading-snug text-ink sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1.5 text-[13px] leading-6 text-muted sm:mt-2 sm:text-sm">{subtitle}</p> : null}
      </div>
      <div className="space-y-4 sm:space-y-5">{children}</div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="mb-2 block text-sm font-semibold text-ink">{children}</span>;
}

function OptionCard({
  icon: Icon,
  title,
  desc,
  selected,
  onClick,
  compact = false,
}: {
  icon: LucideIcon;
  title: string;
  desc?: string;
  selected: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`group flex w-full items-start gap-3 rounded-2xl border p-3.5 text-right transition ${
        selected
          ? "border-brand bg-brand-soft"
          : "border-line bg-surface hover:border-brand/40 hover:bg-surface-2"
      } ${compact ? "items-center" : ""}`}
    >
      <span
        className={`grid shrink-0 place-items-center rounded-xl transition ${
          compact ? "size-9" : "size-11"
        } ${selected ? "bg-brand text-on-brand" : "bg-surface-2 text-brand"}`}
      >
        <Icon className={compact ? "size-4" : "size-5"} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">{title}</span>
        {desc ? <span className="mt-0.5 block text-xs leading-5 text-muted">{desc}</span> : null}
      </span>
      <span
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition ${
          selected ? "border-brand bg-brand text-on-brand" : "border-line text-transparent"
        }`}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    </button>
  );
}

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`rounded-full border px-3.5 py-2.5 text-sm font-medium transition ${
        selected
          ? "border-brand bg-brand text-on-brand"
          : "border-line bg-surface text-ink hover:border-brand/40 hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* BodyTypeStep — three image cards (Ectomorph / Mesomorph /           */
/* Endomorph), image picked by gender, single-select only.             */
/* ------------------------------------------------------------------ */
function BodyTypeStep({
  gender,
  selected,
  onSelect,
}: {
  gender: Gender;
  selected: BodyType | undefined;
  onSelect: (value: BodyType) => void;
}) {
  const prefix = gender === "FEMALE" ? "female" : "male";
  return (
    <StepShell
      eyebrow="درباره تو"
      title="تیپ بدنی تو به کدوم نزدیک‌تره؟"
      subtitle="با توجه به فرم کلی بدن و تجربه‌ای که از تغییر وزن خودت داری، نزدیک‌ترین گزینه رو انتخاب کن. لازم نیست کاملاً مشابه باشی."
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {BODY_TYPE_OPTIONS.map((o, index) => {
          const active = selected === o.value;
          const wide = index === 2;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onSelect(o.value)}
              aria-pressed={active}
              className={`group flex w-full overflow-hidden rounded-2xl border text-right transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${
                wide ? "col-span-2 flex-row sm:col-span-1 sm:flex-col" : "flex-col"
              } ${
                active
                  ? "border-brand bg-brand-soft"
                  : "border-line bg-surface hover:border-brand/40 hover:bg-surface-2"
              }`}
            >
              <span
                className={`relative block h-28 shrink-0 overflow-hidden bg-surface-2 sm:h-auto sm:aspect-3/4 ${
                  wide ? "w-2/5 sm:w-full" : "w-full"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/${prefix}${o.image}.png`}
                  alt={o.title}
                  loading="lazy"
                  className="size-full object-contain transition duration-300 sm:object-cover sm:group-hover:scale-[1.03]"
                />
                <span
                  className={`absolute inset-e-2.5 top-2.5 grid size-6 place-items-center rounded-full border transition ${
                    active ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-transparent"
                  }`}
                >
                  <Check className="size-4" strokeWidth={3} />
                </span>
              </span>
              <span className="flex-1 space-y-1 p-3">
                <span className="block text-sm font-bold leading-6 text-ink">{o.title}</span>
                <span className="block text-[11px] leading-5 text-muted">{o.desc}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="flex items-start gap-1.5 rounded-xl bg-surface-2 px-3 py-2.5 text-[11px] leading-5 text-muted">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        دسته‌بندی‌های تیپ بدنی تقریبی و سنتی‌ان و هر فرد ترکیبی از این ویژگی‌هاست. بیشتر افراد ترکیبی از این ویژگی‌ها رو دارن؛ گزینه‌ای رو انتخاب کن که بیشتر به وضعیت فعلیت شباهت داره.
      </p>
    </StepShell>
  );
}

/* ------------------------------------------------------------------ */
/* NumberField — input and suffix are siblings inside a flex row so   */
/* the placeholder can NEVER overlap the suffix (was: absolute        */
/* positioned suffix on top of a padded input).                       */
/* ------------------------------------------------------------------ */
function NumberField({
  label,
  value,
  onChange,
  placeholder,
  suffix,
  step = 1,
  min,
  max,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  placeholder?: string;
  suffix?: string;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-ink">{label}</span>
      <span className="flex items-stretch gap-0 overflow-hidden rounded-2xl border border-line bg-surface-2 transition-colors focus-within:border-brand focus-within:bg-surface">
        <input
          type="text"
          inputMode={step === 1 ? "numeric" : "decimal"}
          value={value ?? ""}
          onChange={(e) => {
            const raw = toEnglishDigits(e.target.value).replace(",", ".").trim();
            if (raw === "") return onChange(undefined);
            const n = Number(raw);
            onChange(Number.isFinite(n) ? n : undefined);
          }}
          placeholder={placeholder}
          min={min}
          max={max}
          dir="ltr"
          className="tnum min-w-0 flex-1 bg-transparent px-4 py-3 text-start text-ink outline-none placeholder:text-muted"
        />
        {suffix ? (
          <span className="flex shrink-0 items-center border-s border-line/60 bg-surface px-3 text-xs font-medium text-muted">
            {suffix}
          </span>
        ) : null}
      </span>
    </label>
  );
}

function YesNoRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5">
      <span className="text-sm text-ink">{label}</span>
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`rounded-full px-3 py-1 text-xs font-bold transition ${
            value === true ? "bg-brand text-on-brand" : "bg-surface-2 text-muted hover:text-ink"
          }`}
        >
          بله
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`rounded-full px-3 py-1 text-xs font-bold transition ${
            value === false ? "bg-brand text-on-brand" : "bg-surface-2 text-muted hover:text-ink"
          }`}
        >
          خیر
        </button>
      </div>
    </div>
  );
}

/* ====================================================================== */
/* ================= PHOTO + INTERACTIVE OVERLAY MUSCLE MAP =============== */
/* ====================================================================== */

type Gender = "MALE" | "FEMALE";
type BodySide = "front" | "back";

interface MuscleHotspot {
  muscle: MuscleGroup;
  label: string;
  /** مختصات در فضای 1000x1000 متناسب با عکس مربعی 1:1 */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  labelX: number;
  labelY: number;
}

const ANATOMY_IMAGES: Record<`${Gender}-${BodySide}`, string> = {
  "MALE-front": "/images/anatomy/male-front.jpg",
  "MALE-back": "/images/anatomy/male-back.jpg",
  "FEMALE-front": "/images/anatomy/female-front.jpg",
  "FEMALE-back": "/images/anatomy/female-back.jpg",
};

const HOTSPOTS_FRONT_MALE: MuscleHotspot[] = [
  { muscle: "SHOULDERS", label: "سرشانه", cx: 412, cy: 236, rx: 24, ry: 20, labelX: 130, labelY: 205 },
  { muscle: "SHOULDERS", label: "سرشانه", cx: 588, cy: 236, rx: 24, ry: 20, labelX: 870, labelY: 205 },
  { muscle: "CHEST", label: "سینه", cx: 462, cy: 270, rx: 28, ry: 20, labelX: 135, labelY: 265 },
  { muscle: "CHEST", label: "سینه", cx: 538, cy: 270, rx: 28, ry: 20, labelX: 865, labelY: 265 },
  { muscle: "OBLIQUES", label: "پهلو", cx: 452, cy: 332, rx: 14, ry: 30, labelX: 140, labelY: 325 },
  { muscle: "OBLIQUES", label: "پهلو", cx: 548, cy: 332, rx: 14, ry: 30, labelX: 860, labelY: 325 },
  { muscle: "BICEPS", label: "جلو بازو", cx: 376, cy: 336, rx: 18, ry: 30, labelX: 120, labelY: 385 },
  { muscle: "BICEPS", label: "جلو بازو", cx: 624, cy: 336, rx: 18, ry: 30, labelX: 880, labelY: 385 },
  { muscle: "ABS", label: "شکم", cx: 500, cy: 348, rx: 24, ry: 44, labelX: 500, labelY: 420 },
  { muscle: "FOREARMS", label: "ساعد", cx: 336, cy: 424, rx: 16, ry: 30, labelX: 120, labelY: 455 },
  { muscle: "FOREARMS", label: "ساعد", cx: 664, cy: 424, rx: 16, ry: 30, labelX: 880, labelY: 455 },
  { muscle: "QUADRICEPS", label: "چهارسر ران", cx: 456, cy: 585, rx: 28, ry: 64, labelX: 140, labelY: 585 },
  { muscle: "QUADRICEPS", label: "چهارسر ران", cx: 544, cy: 585, rx: 28, ry: 64, labelX: 860, labelY: 585 },
  { muscle: "CALVES", label: "ساق پا", cx: 462, cy: 765, rx: 20, ry: 48, labelX: 160, labelY: 765 },
  { muscle: "CALVES", label: "ساق پا", cx: 538, cy: 765, rx: 20, ry: 48, labelX: 840, labelY: 765 },
];

const HOTSPOTS_BACK_MALE: MuscleHotspot[] = [
  { muscle: "TRAPS", label: "کول", cx: 500, cy: 215, rx: 38, ry: 22, labelX: 500, labelY: 155 },
  { muscle: "SHOULDERS", label: "سرشانه", cx: 412, cy: 236, rx: 24, ry: 20, labelX: 130, labelY: 205 },
  { muscle: "SHOULDERS", label: "سرشانه", cx: 588, cy: 236, rx: 24, ry: 20, labelX: 870, labelY: 205 },
  { muscle: "LATS", label: "زیربغل", cx: 450, cy: 295, rx: 18, ry: 32, labelX: 135, labelY: 275 },
  { muscle: "LATS", label: "زیربغل", cx: 550, cy: 295, rx: 18, ry: 32, labelX: 865, labelY: 275 },
  { muscle: "BACK", label: "پشت", cx: 500, cy: 282, rx: 22, ry: 28, labelX: 500, labelY: 282 },
  { muscle: "TRICEPS", label: "پشت بازو", cx: 376, cy: 336, rx: 18, ry: 30, labelX: 120, labelY: 350 },
  { muscle: "TRICEPS", label: "پشت بازو", cx: 624, cy: 336, rx: 18, ry: 30, labelX: 880, labelY: 350 },
  { muscle: "LOWER_BACK", label: "کمر", cx: 500, cy: 365, rx: 24, ry: 28, labelX: 500, labelY: 365 },
  { muscle: "GLUTES", label: "باسن", cx: 460, cy: 455, rx: 26, ry: 30, labelX: 140, labelY: 455 },
  { muscle: "GLUTES", label: "باسن", cx: 540, cy: 455, rx: 26, ry: 30, labelX: 860, labelY: 455 },
  { muscle: "HAMSTRINGS", label: "همسترینگ", cx: 456, cy: 585, rx: 26, ry: 60, labelX: 140, labelY: 585 },
  { muscle: "HAMSTRINGS", label: "همسترینگ", cx: 544, cy: 585, rx: 26, ry: 60, labelX: 860, labelY: 585 },
  { muscle: "CALVES", label: "ساق پا", cx: 462, cy: 755, rx: 20, ry: 46, labelX: 160, labelY: 755 },
  { muscle: "CALVES", label: "ساق پا", cx: 538, cy: 755, rx: 20, ry: 46, labelX: 840, labelY: 755 },
];

const HOTSPOTS_FRONT_FEMALE: MuscleHotspot[] = HOTSPOTS_FRONT_MALE.map((h) => ({
  ...h,
  cx: h.muscle === "ABS" ? 500 : 500 + (h.cx - 500) * 0.92,
  labelX: h.muscle === "ABS" ? 500 : h.labelX < 500 ? h.labelX + 12 : h.labelX - 12,
}));

const HOTSPOTS_BACK_FEMALE: MuscleHotspot[] = HOTSPOTS_BACK_MALE.map((h) => ({
  ...h,
  cx:
    h.muscle === "TRAPS" || h.muscle === "BACK" || h.muscle === "LOWER_BACK"
      ? 500
      : 500 + (h.cx - 500) * 0.93,
  labelX:
    h.muscle === "TRAPS" || h.muscle === "BACK" || h.muscle === "LOWER_BACK"
      ? 500
      : h.labelX < 500
        ? h.labelX + 12
        : h.labelX - 12,
}));

function MuscleMap({
  gender,
  side,
  selected,
  hovered,
  onHover,
  onToggle,
}: {
  gender: Gender;
  side: BodySide;
  selected: MuscleGroup[];
  hovered: MuscleGroup | null;
  onHover: (m: MuscleGroup | null) => void;
  onToggle: (m: MuscleGroup) => void;
}) {
  const imageSrc = ANATOMY_IMAGES[`${gender}-${side}`];
  const hotspots =
    side === "front"
      ? gender === "FEMALE"
        ? HOTSPOTS_FRONT_FEMALE
        : HOTSPOTS_FRONT_MALE
      : gender === "FEMALE"
        ? HOTSPOTS_BACK_FEMALE
        : HOTSPOTS_BACK_MALE;

  return (
    <div className="relative mx-auto w-full max-w-[360px] overflow-hidden rounded-2xl border border-line bg-surface-2 select-none">
      <img
        src={imageSrc}
        alt={`تصویر بافت ماهیچه‌ای ${gender === "FEMALE" ? "زن" : "مرد"} — نمای ${side === "front" ? "جلو" : "پشت"}`}
        className="block aspect-square w-full object-cover"
        draggable={false}
      />

      <svg
        viewBox="0 0 1000 1000"
        className="absolute inset-0 h-full w-full"
        role="group"
        aria-label={`نواحی عضلانی قابل انتخاب — نمای ${side === "front" ? "جلو" : "پشت"}`}
      >
        {hotspots.map((spot, idx) => {
          const isSelected = selected.includes(spot.muscle);
          const isHovered = hovered === spot.muscle;
          const active = isSelected || isHovered;

          return (
            <g
              key={`${spot.muscle}-${idx}`}
              onClick={() => onToggle(spot.muscle)}
              onMouseEnter={() => onHover(spot.muscle)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(spot.muscle)}
              onBlur={() => onHover(null)}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={spot.label}
              className="cursor-pointer outline-none"
            >
              <ellipse
                cx={spot.cx}
                cy={spot.cy}
                rx={spot.rx}
                ry={spot.ry}
                className={[
                  "transition-all duration-200",
                  isSelected
                    ? "fill-brand/35 stroke-brand"
                    : isHovered
                      ? "fill-brand/25 stroke-brand"
                      : "fill-transparent stroke-transparent hover:fill-brand/20",
                ].join(" ")}
                strokeWidth={active ? 4 : 2}
              />

              {active ? (
                <>
                  <line
                    x1={spot.cx}
                    y1={spot.cy}
                    x2={spot.labelX}
                    y2={spot.labelY}
                    className="stroke-brand"
                    strokeWidth={3}
                    strokeDasharray="6 5"
                  />
                  <circle cx={spot.cx} cy={spot.cy} r={8} className="fill-brand" />
                  <g transform={`translate(${spot.labelX}, ${spot.labelY})`}>
                    <rect
                      x={-84}
                      y={-22}
                      width={168}
                      height={44}
                      rx={22}
                      className="fill-surface/95 stroke-brand"
                      strokeWidth={2.5}
                    />
                    <text
                      x={0}
                      y={1}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="fill-ink text-[24px] font-extrabold"
                    >
                      {spot.label}
                    </text>
                  </g>
                </>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function MuscleStep({
  gender,
  selected,
  onToggle,
}: {
  gender: Gender;
  selected: MuscleGroup[] | undefined;
  onToggle: (muscle: MuscleGroup) => void;
}) {
  const [side, setSide] = useState<BodySide>("front");
  const [hovered, setHovered] = useState<MuscleGroup | null>(null);
  const safeSelected = selected ?? [];
  const list = side === "front" ? MUSCLE_FRONT : MUSCLE_BACK;
  const isSelected = (m: MuscleGroup) => safeSelected.includes(m);

  return (
    <StepShell
      eyebrow="عضلات هدف"
      title="روی کدام عضلات تمرکز بیشتری داری؟"
      subtitle="روی هر عضله در تصویر کلیک کن یا از لیست پایین انتخاب کن."
    >
      <div className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <div className="inline-flex rounded-full bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setSide("front")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                side === "front" ? "bg-brand text-on-brand" : "text-muted hover:text-ink"
              }`}
            >
              نمای جلو
            </button>
            <button
              type="button"
              onClick={() => setSide("back")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                side === "back" ? "bg-brand text-on-brand" : "text-muted hover:text-ink"
              }`}
            >
              نمای پشت
            </button>
          </div>
          <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
            {faNum(safeSelected.length)} انتخاب
          </span>
        </div>

        <div className="mt-4">
          <MuscleMap
            gender={gender}
            side={side}
            selected={safeSelected}
            hovered={hovered}
            onHover={setHovered}
            onToggle={onToggle}
          />
        </div>

        {safeSelected.length > 0 ? (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-2 text-[11px] font-semibold text-muted">انتخاب‌شده‌ها</p>
            <div className="flex flex-wrap gap-1.5">
              {safeSelected.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onToggle(m)}
                  className="group inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-[11px] font-bold text-on-brand transition hover:opacity-85"
                >
                  {MUSCLE_LABEL[m] ?? m}
                  <span className="text-on-brand/70 group-hover:text-on-brand">×</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div>
        <Label>یا از لیست انتخاب کن</Label>
        <div className="flex flex-wrap gap-2">
          {list.map((m) => (
            <Chip
              key={m.value}
              selected={isSelected(m.value)}
              onClick={() => onToggle(m.value)}
            >
              {m.label}
            </Chip>
          ))}
        </div>
        {safeSelected.some((m) => !list.some((l) => l.value === m)) ? (
          <p className="mt-2 text-[11px] leading-5 text-muted">
            <Info className="me-1 inline size-3.5" />
            برخی عضلات در نمای دیگر هم انتخاب شده‌اند. برای دیدن همه، نمای جلو و پشت را بررسی کن.
          </p>
        ) : null}
      </div>
    </StepShell>
  );
}

function ReviewStep({
  answers,
  onEdit,
}: {
  answers: OnboardingAnswers;
  onEdit: (step: number) => void;
}) {
  const rows: { step: number; label: string; value: string }[] = [
    { step: 1, label: "نوع تمرین", value: answers.trainingType ? TYPE_LABEL[answers.trainingType] : "—" },
    { step: 2, label: "هدف", value: answers.goal ? GOAL_LABEL[answers.goal] : "—" },
    { step: 3, label: "جنسیت", value: answers.gender ? GENDER_LABEL[answers.gender] : "—" },
    { step: 4, label: "تیپ بدنی", value: answers.bodyType ? BODY_TYPE_LABEL[answers.bodyType] : "—" },
    { step: 5, label: "سن", value: answers.age ? `${faNum(answers.age)} سال` : "—" },
    { step: 6, label: "سطح تجربه", value: answers.experienceLevel ? LEVEL_LABEL[answers.experienceLevel] : "—" },
    { step: 7, label: "قد", value: answers.heightCm ? `${faNum(answers.heightCm)} سانتی‌متر` : "—" },
    { step: 8, label: "وزن", value: [answers.currentWeightKg ? `${faNum(answers.currentWeightKg)} kg` : null, answers.targetWeightKg ? `هدف: ${faNum(answers.targetWeightKg)} kg` : null].filter(Boolean).join(" · ") || "—" },
    { step: 10, label: "محل و تجهیزات", value: [answers.location ? LOC_LABEL[answers.location] : null, answers.equipment?.length ? `${faNum(answers.equipment.length)} تجهیز` : null].filter(Boolean).join(" · ") || "—" },
    { step: 11, label: "برنامه هفتگی", value: [answers.sessionsPerWeek ? `${faNum(answers.sessionsPerWeek)} جلسه` : null, answers.sessionDurationMin ? `${faNum(answers.sessionDurationMin)} دقیقه` : null, answers.trainingDays?.length ? answers.trainingDays.map((d) => DAY_LABELS[d]).join("، ") : null].filter(Boolean).join(" · ") || "—" },
    { step: 12, label: "ساختار", value: answers.splitType ? SPLIT_LABEL[answers.splitType] : "—" },
    { step: 15, label: "عضلات هدف", value: answers.muscleFocus?.length ? answers.muscleFocus.map((m) => MUSCLE_LABEL[m] ?? m).join("، ") : "—" },
    { step: 16, label: "فعالیت روزانه", value: answers.activityLevel ? ACT_LABEL[answers.activityLevel] : "—" },
    { step: 14, label: "آسیب‌دیدگی", value: answers.hasInjury ? (answers.injuries?.map((i) => PAIN_LABEL[i.area] ?? i.area).join("، ") || "دارد") : "ندارد" },
    { step: 17, label: "روش برنامه", value: answers.programDelivery === "MANUAL" ? "وارد کردن برنامه شخصی" : "ساخت برنامه اختصاصی" },
  ];

  return (
    <StepShell eyebrow="مرور" title="یک نگاه به اطلاعاتت" subtitle="می‌توانی هر بخش را ویرایش کنی.">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {rows.map((row, index) => (
          <div
            key={row.label + index}
            className={`flex items-start justify-between gap-3 px-4 py-3 ${
              index > 0 ? "border-t border-line" : ""
            }`}
          >
            <div className="min-w-0">
              <p className="text-xs text-muted">{row.label}</p>
              <p className="mt-0.5 text-sm font-semibold text-ink">{row.value}</p>
            </div>
            <button
              type="button"
              onClick={() => onEdit(row.step)}
              className="flex shrink-0 items-center gap-1 text-xs font-bold text-brand hover:opacity-80"
            >
              <Pencil className="size-3.5" />
              ویرایش
            </button>
          </div>
        ))}
      </div>
    </StepShell>
  );
}
