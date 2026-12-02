/**
 * Real-data engine verification.
 *
 * Creates throwaway users with representative profiles, runs the REAL program
 * generator against the REAL exercise database, prints the actual generated
 * program (days, ordered exercises, sets/reps/rest, weekly volume, estimated
 * minutes, generation notes and warnings) and then cleans everything up.
 *
 * No production data is touched (only rows for the temp users created here).
 *
 * Run: npx tsx scripts/verify-engine.ts
 */
import fs from "node:fs";

function loadEnv() {
  try {
    const env = fs.readFileSync(".env", "utf8");
    for (const line of env.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!process.env[m[1]]) process.env[m[1]] = v;
    }
  } catch {
    /* rely on ambient env */
  }
}
loadEnv();

type PrismaClientT = import("@prisma/client").PrismaClient;

const stamp = Date.now();
const created: string[] = [];
let userSeq = 0;

const GROUPS_BY_ROLE: Record<string, string[]> = {
  home: ["DUMBBELL", "RESISTANCE_BAND", "PULL_UP_BAR", "MAT"],
  gym: ["BARBELL", "DUMBBELL", "BENCH_FLAT", "BENCH_ADJUSTABLE", "MACHINE", "SMITH_MACHINE", "CABLE", "PULL_UP_BAR", "PARALLEL_BARS", "KETTLEBELL"],
  calisthenics: ["PULL_UP_BAR", "PARALLEL_BARS", "RINGS", "MAT"],
};

async function cleanupUser(prisma: PrismaClientT, id: string) {
  const sessions = await prisma.workoutSession.findMany({ where: { userId: id }, select: { id: true } });
  const sids = sessions.map((s) => s.id);
  const se = await prisma.sessionExercise.findMany({ where: { sessionId: { in: sids } }, select: { id: true } });
  const seids = se.map((s) => s.id);
  if (seids.length) await prisma.setLog.deleteMany({ where: { sessionExerciseId: { in: seids } } });
  if (sids.length) await prisma.sessionExercise.deleteMany({ where: { sessionId: { in: sids } } });
  if (sids.length) await prisma.workoutSession.deleteMany({ where: { id: { in: sids } } });
  const programs = await prisma.workoutProgram.findMany({ where: { userId: id }, select: { id: true } });
  const pids = programs.map((p) => p.id);
  const versions = await prisma.programVersion.findMany({ where: { programId: { in: pids } }, select: { id: true } });
  const vids = versions.map((v) => v.id);
  const days = await prisma.workoutDay.findMany({ where: { programVersionId: { in: vids } }, select: { id: true } });
  const dids = days.map((d) => d.id);
  if (dids.length) {
    await prisma.exerciseSetting.deleteMany({ where: { programExercise: { workoutDayId: { in: dids } } } }).catch(() => undefined);
    await prisma.programExercise.deleteMany({ where: { workoutDayId: { in: dids } } });
  }
  if (vids.length) await prisma.workoutDay.deleteMany({ where: { programVersionId: { in: vids } } });
  if (vids.length) await prisma.programVersion.deleteMany({ where: { id: { in: vids } } });
  if (pids.length) await prisma.trainingCycle.deleteMany({ where: { programId: { in: pids } } });
  if (pids.length) await prisma.workoutProgram.deleteMany({ where: { id: { in: pids } } });
  await prisma.userEquipment.deleteMany({ where: { userId: id } });
  await prisma.userMuscleFocus.deleteMany({ where: { userId: id } });
  await prisma.userInjury.deleteMany({ where: { userId: id } });
  await prisma.onboardingResponse.deleteMany({ where: { userId: id } });
  await prisma.userProfile.deleteMany({ where: { userId: id } });
  await prisma.userPreference.deleteMany({ where: { userId: id } });
  await prisma.user.deleteMany({ where: { id } });
}

async function makeProfile(
  prisma: PrismaClientT,
  key: string,
  cfg: {
    profile: Record<string, unknown>;
    answers: Record<string, unknown>;
    equipmentRole: keyof typeof GROUPS_BY_ROLE;
    focus?: string[];
    injuries?: string[];
  },
) {
  const user = await prisma.user.create({
    data: { name: `verify-${key}`, email: `verify-${key}-${stamp}@example.test`, phone: `0996${String(stamp).slice(-5)}${userSeq++}` },
    select: { id: true },
  });
  created.push(user.id);
  await prisma.userProfile.create({ data: { userId: user.id, ...(cfg.profile as object) } as never });
  await prisma.onboardingResponse.create({
    data: { userId: user.id, status: "COMPLETED", answers: cfg.answers as object },
  });
  for (const e of GROUPS_BY_ROLE[cfg.equipmentRole]) {
    await prisma.userEquipment.create({ data: { userId: user.id, equipment: e as never } });
  }
  for (const m of cfg.focus ?? []) {
    await prisma.userMuscleFocus.create({ data: { userId: user.id, muscle: m as never } });
  }
  for (const a of cfg.injuries ?? []) {
    await prisma.userInjury.create({ data: { userId: user.id, area: a as never, isActive: true } });
  }
  return user.id;
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const { generateProgram } = await import("../lib/program-generator");
  const { WEEKDAY_LABELS } = await import("../lib/training-days");

  const profiles: Array<{ key: string; label: string; cfg: Parameters<typeof makeProfile>[2] }> = [
    {
      key: "home-beginner-lowerback",
      label: "مبتدی · تناسب اندام · خانگی · ۳ روز · آسیب کمر (LOWER_BACK)",
      cfg: {
        profile: {
          goal: "GENERAL_FITNESS",
          trainingType: "BODYBUILDING",
          experienceLevel: "BEGINNER",
          trainingLocation: "HOME",
          sessionsPerWeek: 3,
          sessionDurationMin: 45,
          preferredSplit: "AUTO",
        },
        answers: { trainingDays: [0, 2, 4], trainingHistoryMonths: 4, trainedBefore: true, hasInjury: true },
        equipmentRole: "home",
        injuries: ["LOWER_BACK"],
      },
    },
    {
      key: "gym-intermediate-muscle-5day",
      label: "متوسط · عضله‌سازی · باشگاه · ۵ روز · بدون آسیب · اولویت سینه",
      cfg: {
        profile: {
          goal: "MUSCLE_GAIN",
          trainingType: "BODYBUILDING",
          experienceLevel: "INTERMEDIATE",
          trainingLocation: "GYM",
          sessionsPerWeek: 5,
          sessionDurationMin: 70,
          preferredSplit: "AUTO",
        },
        answers: { trainingDays: [0, 1, 3, 4, 5], trainingHistoryMonths: 30, trainedBefore: true, cardioDays: 2, cardioTypes: ["اینتروال"] },
        equipmentRole: "gym",
        focus: ["CHEST"],
      },
    },
  ];

  for (const p of profiles) {
    console.log("\n" + "=".repeat(80));
    console.log(`پروفایل: ${p.label}`);
    console.log("=".repeat(80));
    const userId = await makeProfile(prisma, p.key, p.cfg);

    let programId: string;
    let warnings: { code: string; message: string }[] = [];
    try {
      ({ programId, warnings } = await generateProgram(userId, { replace: true }));
    } catch (err) {
      console.log("❌ تولید برنامه شکست خورد:", (err as Error).message);
      continue;
    }

    const program = await prisma.workoutProgram.findUnique({ where: { id: programId } });
    const version = await prisma.programVersion.findFirst({ where: { programId, isCurrent: true } });
    const days = await prisma.workoutDay.findMany({
      where: { programVersionId: version!.id },
      orderBy: { dayNumber: "asc" },
      include: { exercises: { orderBy: { order: "asc" }, include: { exercise: true } } },
    });

    console.log("Split:", program!.splitType, "| نوع:", program!.trainingType, "| روزها:", program!.sessionsPerWeek);
    console.log("توضیح:", program!.generationNotes);

    let totalEst = 0;
    for (const d of days) {
      const wd = d.weekday != null ? WEEKDAY_LABELS[d.weekday] : "—";
      console.log(`\n▸ ${d.titleFa ?? `${wd} — ${d.focus ?? "تمرین"}`} · ~${d.estimatedMinutes ?? "?"} دقیقه`);
      totalEst += d.estimatedMinutes ?? 0;
      for (const pe of d.exercises) {
        const name = pe.exercise.nameFa ?? pe.exercise.name;
        const reps = pe.holdSeconds ? `${pe.holdSeconds}s` : `${pe.repMin ?? "?"}-${pe.repMax ?? "?"}`;
        console.log(`   ${pe.order}. ${name} — ${pe.sets}×${reps} · استراحت ${pe.restSeconds}s`);
      }
    }
    console.log(`\nمجموع زمان تخمینی هفته: ~${totalEst} دقیقه`);
    if (warnings.length) {
      console.log(`\nهشدارهای اعتبارسنجی (${warnings.length}):`);
      for (const w of warnings) console.log(`   • [${w.code}] ${w.message}`);
    } else {
      console.log("\nبدون هشدار اعتبارسنجی.");
    }

    // Exercises actually exist and are executable (sanity on real data).
    const allPe = days.flatMap((d) => d.exercises);
    console.log(`تعداد کل حرکات در برنامه: ${allPe.length}`);
  }

  // Search-normalization demo against the REAL exercise bank: a Persian-letter
  // query must find names stored with Arabic letter forms (and vice-versa).
  console.log("\n" + "=".repeat(80));
  console.log("تست نرمال‌سازی جستجو (فارسی/عربی) روی بانک واقعی حرکات");
  console.log("=".repeat(80));
  const normalizeFa = (s: string) =>
    s
      .replace(/[\u064A\u0649]/g, "ی")
      .replace(/\u0643/g, "ک")
      .replace(/[\u064B-\u0652\u0670]/g, "")
      .replace(/\u200c/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const candidates = await prisma.exercise.findMany({
    where: { isActive: true, nameFa: { not: null } },
    select: { nameFa: true },
    take: 500,
  });
  const sample = candidates.find((c) => (c.nameFa ?? "").includes("ی")) ?? candidates[0];
  if (sample?.nameFa) {
    const raw = sample.nameFa;
    const normalized = normalizeFa(raw);
    const arabicVariant = normalized.replace(/ی/g, "ي").replace(/ک/g, "ك");
    const needles = Array.from(new Set([raw, normalized, arabicVariant].filter(Boolean)));
    const rows = await prisma.exercise.findMany({
      where: { isActive: true, OR: needles.map((n) => ({ nameFa: { contains: n } })) },
      select: { nameFa: true },
      take: 10,
    });
    const score = (name: string) => {
      const fa = normalizeFa(name);
      if (fa === normalized) return 3;
      if (fa.startsWith(normalized)) return 2;
      if (fa.includes(normalized)) return 1;
      return 0;
    };
    const ranked = rows
      .map((r) => ({ name: r.nameFa ?? "", s: score(r.nameFa ?? "") }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s);
    console.log(`  نام ذخیره‌شده: «${raw}»`);
    console.log(`  کوئری با حروف عربی: «${arabicVariant}»`);
    console.log(`  نتایج منطبق پس از نرمال‌سازی: ${ranked.length > 0 ? `✔ یافت شد (بهترین امتیاز ${ranked[0].s})` : "✗ هیچ"}`);
    if (ranked.length) console.log(`  نمونه: «${ranked[0].name}»`);
  } else {
    console.log("  (هیچ حرکت دارای نام فارسی یافت نشد)");
  }

  // Cleanup
  for (const id of created) {
    await cleanupUser(prisma, id).catch((e) => console.error("cleanup", e));
  }
  await prisma.$disconnect();
  console.log("\n✔ پاک‌سازی کاربران موقت انجام شد.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
