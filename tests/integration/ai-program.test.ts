/* eslint-disable @typescript-eslint/no-explicit-any -- test harness uses loose Prisma/catalog payloads */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// ---- Load .env BEFORE any module that constructs a PrismaClient is imported. ----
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
    /* rely on the ambient environment */
  }
}
loadEnv();

let prisma: import("@prisma/client").PrismaClient;
let generateProgramWithAi: typeof import("../../lib/ai-program").generateProgramWithAi;
let getAiQuotaStatus: typeof import("../../lib/ai-program").getAiQuotaStatus;
let AiQuotaError: typeof import("../../lib/ai-program").AiQuotaError;
let getAiProgramConfig: typeof import("../../lib/ai-config").getAiProgramConfig;
let monthBucket: typeof import("../../lib/ai-program").monthBucket;

const stamp = Date.now();
const phones: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];

type Row = {
  id: string;
  slug: string;
  name: string;
  nameFa: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  isCompound: boolean;
};

let catalog: Row[] = [];

/** First catalog exercise whose primary muscles include one of `muscles`. */
function pick(muscles: string[], opts: { compound?: boolean; exclude?: Set<string> } = {}): Row | null {
  const exclude = opts.exclude ?? new Set<string>();
  for (const ex of catalog) {
    if (exclude.has(ex.id)) continue;
    if (opts.compound != null && ex.isCompound !== opts.compound) continue;
    if (ex.primaryMuscles.some((m) => muscles.includes(m))) return ex;
  }
  return null;
}

async function createUser(opts: { withSubscription?: boolean } = {}): Promise<{ userId: string; phone: string }> {
  const phone = `0912${String(stamp).slice(-7)}${String(phones.length).padStart(2, "0")}`;
  const user = await prisma.user.create({
    data: { name: "AI Test", phone, phoneVerifiedAt: new Date(), isOnboarded: true },
    select: { id: true },
  });
  userIds.push(user.id);
  phones.push(phone);

  await prisma.userProfile.create({
    data: {
      userId: user.id,
      trainingType: "BODYBUILDING",
      goal: "MUSCLE_GAIN",
      experienceLevel: "INTERMEDIATE",
      trainingLocation: "GYM",
      sessionsPerWeek: 3,
      sessionDurationMin: 60,
      preferredSplit: "AUTO",
    },
  });
  await prisma.onboardingResponse.create({
    data: {
      userId: user.id,
      status: "COMPLETED",
      lastStep: 18,
      answers: { trainingDays: [0, 2, 4], programDelivery: "AUTO" },
    },
  });
  await prisma.userPreference.create({ data: { userId: user.id, timeZone: "Asia/Tehran" } });

  // Grant every equipment the catalog can require so equipmentSatisfied passes.
  const equip = new Set<string>();
  for (const ex of catalog) for (const e of ex.equipment) equip.add(e);
  for (const e of equip) {
    await prisma.userEquipment.create({ data: { userId: user.id, equipment: e as any } });
  }

  if (opts.withSubscription) {
    const plan = await prisma.subscriptionPlan.create({
      data: { code: `ai-test-${stamp}-${planIds.length}`, title: "AI Test", durationDays: 30, priceToman: 0 },
      select: { id: true },
    });
    planIds.push(plan.id);
    await prisma.userSubscription.create({
      data: {
        userId: user.id,
        planId: plan.id,
        status: "ACTIVE",
        startsAt: new Date(Date.now() - 1000),
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
        daysGranted: 30,
      },
    });
  }

  return { userId: user.id, phone };
}

/** Build a valid AI program JSON referencing real catalog exercises. */
function buildProgramJson(): unknown {
  const used = new Set<string>();
  const take = (muscles: string[], compound?: boolean): Row => {
    const r = pick(muscles, { compound, exclude: used });
    assert.ok(r, `no catalog exercise for ${muscles.join(",")}`);
    used.add(r.id);
    return r;
  };

  const ex = (r: Row) => ({
    exerciseId: r.id,
    slug: r.slug,
    sets: 3,
    repMin: 8,
    repMax: 12,
    rirTarget: 2,
    restSeconds: 90,
    coachingNotes: "تمرکز روی کنترل منفی",
  });

  const pushDay = [take(["CHEST", "UPPER_CHEST"]), take(["SHOULDERS", "FRONT_DELTS", "SIDE_DELTS"]), take(["TRICEPS"])];
  const pullDay = [take(["LATS", "BACK"]), take(["UPPER_BACK", "TRAPS"]), take(["BICEPS"])];
  const legDay = [take(["QUADRICEPS"]), take(["HAMSTRINGS"]), take(["GLUTES", "CALVES", "ADDUCTORS"])];

  return {
    program: {
      title: "برنامه تست هوش مصنوعی",
      trainingType: "BODYBUILDING",
      goal: "MUSCLE_GAIN",
      splitType: "PUSH_PULL_LEGS",
      sessionsPerWeek: 3,
      generationNotes: "برنامه تستی",
    },
    cycle: { title: "چرخه تست", durationWeeks: 8, deloadWeek: 8, notes: "تست" },
    days: [
      { dayNumber: 1, weekday: 0, title: "Push", titleFa: "پرس", focus: "سینه و سرشانه", dailyNoteFa: "روز پرس با تمرکز روی سینه.", estimatedMinutes: 45, isRestDay: false, exercises: pushDay.map(ex) },
      { dayNumber: 2, weekday: 2, title: "Pull", titleFa: "کشش", focus: "پشت و بازو", dailyNoteFa: "روز کشش با تمرکز روی زیربغل.", estimatedMinutes: 45, isRestDay: false, exercises: pullDay.map(ex) },
      { dayNumber: 3, weekday: 4, title: "Legs", titleFa: "پا", focus: "پا", dailyNoteFa: "روز پا با تمرکز روی چهارسر.", estimatedMinutes: 45, isRestDay: false, exercises: legDay.map(ex) },
    ],
  };
}

function stubFetch(
  handler: (call: number) => { ok: boolean; json?: () => Promise<unknown> },
  opts: { probeOk?: boolean } = {},
) {
  const probeOk = opts.probeOk ?? true;
  let call = 0;
  globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
    // Probe requests set a small `max_tokens`; the real program request does not.
    let isProbe = false;
    try {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      isProbe = body != null && typeof body.max_tokens === "number";
    } catch {
      isProbe = false;
    }
    if (isProbe) {
      return (probeOk
        ? { ok: true, json: async () => ({ choices: [{ message: { content: "OK" } }] }) }
        : { ok: false }) as unknown as Response;
    }
    const res = handler(call++);
    return {
      ok: res.ok,
      json: res.json ?? (async () => ({})),
    } as unknown as Response;
  }) as typeof fetch;
}

let realFetch: typeof fetch;

before(async () => {
  realFetch = globalThis.fetch;
  const [{ PrismaClient }, aiProgram, aiConfig] = await Promise.all([
    import("@prisma/client"),
    import("../../lib/ai-program"),
    import("../../lib/ai-config"),
  ]);
  prisma = new PrismaClient();
  generateProgramWithAi = aiProgram.generateProgramWithAi;
  getAiQuotaStatus = aiProgram.getAiQuotaStatus;
  AiQuotaError = aiProgram.AiQuotaError;
  getAiProgramConfig = aiConfig.getAiProgramConfig;
  monthBucket = aiProgram.monthBucket;

  catalog = (await prisma.exercise.findMany({
    select: {
      id: true,
      slug: true,
      name: true,
      nameFa: true,
      primaryMuscles: true,
      secondaryMuscles: true,
      equipment: true,
      isCompound: true,
    },
  })) as Row[];
  assert.ok(catalog.length > 50, "catalog should be seeded");
});

after(async () => {
  globalThis.fetch = realFetch;
  for (const id of userIds) {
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

    await prisma.aiProgramUsage.deleteMany({ where: { userId: id } });
    await prisma.userSubscription.deleteMany({ where: { userId: id } });
    await prisma.userEquipment.deleteMany({ where: { userId: id } });
    await prisma.userMuscleFocus.deleteMany({ where: { userId: id } });
    await prisma.userInjury.deleteMany({ where: { userId: id } });
    await prisma.onboardingResponse.deleteMany({ where: { userId: id } });
    await prisma.userProfile.deleteMany({ where: { userId: id } });
    await prisma.userPreference.deleteMany({ where: { userId: id } });
    await prisma.user.deleteMany({ where: { id } });
  }
  if (planIds.length) await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.$disconnect();
});

test("AI: skips a bad model reply and persists a valid program from the next model (dailyNoteFa + generationSource)", async () => {
  const { userId } = await createUser();
  const config = await getAiProgramConfig();
  const good = buildProgramJson();

  // Model #1 returns invalid JSON; model #2 returns a valid program.
  stubFetch((call) =>
    call === 0
      ? { ok: true, json: async () => ({ choices: [{ message: { content: "not json at all" } }] }) }
      : { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) },
  );

  try {
    const res = await generateProgramWithAi(userId, { replace: true });
    assert.ok(res.programId, "program id returned");

    const program = await prisma.workoutProgram.findUnique({
      where: { id: res.programId },
      select: {
        status: true,
        generationSource: true,
        trainingType: true,
        versions: {
          where: { isCurrent: true },
          select: { days: { select: { dailyNoteFa: true, weekday: true, exercises: { select: { order: true } } } } },
        },
      },
    });
    assert.equal(program?.status, "ACTIVE");
    assert.equal(program?.trainingType, "BODYBUILDING");
    assert.ok(program?.generationSource?.startsWith("AI:"), `source=${program?.generationSource}`);
    // Second model in the configured order produced it.
    assert.equal(program?.generationSource, `AI:${config.models[1]}`);

    const days = program?.versions[0]?.days ?? [];
    assert.equal(days.length, 3);
    assert.ok(days.every((d) => typeof d.dailyNoteFa === "string" && d.dailyNoteFa!.length > 0));
    assert.deepEqual(days.map((d) => d.weekday).sort(), [0, 2, 4]);

    // Free quota consumed exactly once.
    const used = await prisma.aiProgramUsage.count({ where: { userId, kind: "FREE" } });
    assert.equal(used, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("AI: a non-subscriber gets only one free generation; the second throws FREE_EXHAUSTED", async () => {
  const { userId } = await createUser();
  const good = buildProgramJson();

  stubFetch(() => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) }));
  try {
    await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }

  await assert.rejects(
    () => generateProgramWithAi(userId, { replace: true }),
    (err: any) => err instanceof AiQuotaError && err.reason === "FREE_EXHAUSTED",
  );
});

test("AI: total failure releases the quota and falls back to the deterministic engine", async () => {
  const { userId } = await createUser();

  // Every model call fails.
  stubFetch(() => ({ ok: false }));
  let res: { programId: string };
  try {
    res = await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }

  const program = await prisma.workoutProgram.findUnique({
    where: { id: res.programId },
    select: { status: true, generationSource: true },
  });
  assert.equal(program?.status, "ACTIVE");
  assert.equal(program?.generationSource, "ALGORITHM");

  // The held slot was released so the user can retry AI later.
  const used = await prisma.aiProgramUsage.count({ where: { userId } });
  assert.equal(used, 0);
});

test("AI: a subscriber is limited to two generations per calendar month", async () => {
  const { userId } = await createUser({ withSubscription: true });
  const good = buildProgramJson();

  stubFetch(() => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) }));
  try {
    await generateProgramWithAi(userId, { replace: true });
    await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }

  await assert.rejects(
    () => generateProgramWithAi(userId, { replace: true }),
    (err: any) => err instanceof AiQuotaError && err.reason === "MONTHLY_CAP",
  );
  const used = await prisma.aiProgramUsage.count({ where: { userId, kind: "SUBSCRIPTION" } });
  assert.equal(used, 2);
});

test("quota: free status flips only after a successful build; a failed build consumes nothing", async () => {
  const { userId } = await createUser();
  const good = buildProgramJson();

  // Before any build: free slot available.
  const before = await getAiQuotaStatus(userId);
  assert.equal(before.isSubscriber, false);
  assert.equal(before.freeAvailable, true);
  assert.equal(before.canGenerate, true);

  // A total AI failure falls back to the algorithm and must NOT consume quota.
  stubFetch(() => ({ ok: false }));
  try {
    await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }
  const afterFailure = await getAiQuotaStatus(userId);
  assert.equal(afterFailure.freeAvailable, true, "failed build must not consume the free slot");
  assert.equal(await prisma.aiProgramUsage.count({ where: { userId } }), 0);

  // A successful build consumes the free slot exactly once.
  stubFetch(() => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) }));
  try {
    await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }
  const afterSuccess = await getAiQuotaStatus(userId);
  assert.equal(afterSuccess.freeAvailable, false);
  assert.equal(afterSuccess.freeUsed, true);
  assert.equal(afterSuccess.canGenerate, false);
  assert.equal(await prisma.aiProgramUsage.count({ where: { userId } }), 1);
});

test("quota: subscriber status reports monthly used/remaining and a failed build does not count", async () => {
  const { userId } = await createUser({ withSubscription: true });
  const good = buildProgramJson();

  const before = await getAiQuotaStatus(userId);
  assert.equal(before.isSubscriber, true);
  assert.equal(before.monthlyLimit, 2);
  assert.equal(before.monthlyUsed, 0);
  assert.equal(before.monthlyRemaining, 2);

  stubFetch(() => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) }));
  try {
    await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }

  const after = await getAiQuotaStatus(userId);
  assert.equal(after.monthlyUsed, 1);
  assert.equal(after.monthlyRemaining, 1);
  assert.equal(after.canGenerate, true);
  assert.equal(await prisma.aiProgramUsage.count({ where: { userId, kind: "SUBSCRIPTION" } }), 1);
});

test("AI: models that fail the probe are skipped before the real request", async () => {
  const { userId } = await createUser({});
  const good = buildProgramJson();
  let realCalls = 0;

  // Every model fails the tiny probe, so the real (large) request must NEVER be
  // sent — the engine should fall straight back to the deterministic builder.
  stubFetch(
    () => {
      realCalls += 1;
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) };
    },
    { probeOk: false },
  );
  let res: Awaited<ReturnType<typeof generateProgramWithAi>>;
  try {
    res = await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }

  const program = await prisma.workoutProgram.findUnique({
    where: { id: res.programId },
    select: { generationSource: true },
  });
  assert.equal(program?.generationSource, "ALGORITHM");
  assert.equal(realCalls, 0, "no real model call should be made when every probe fails");
  assert.equal(await prisma.aiProgramUsage.count({ where: { userId } }), 0);
});

test("quota: capacity pack credits let an exhausted free user generate again and are consumed one at a time", async () => {
  const { userId, phone } = await createUser();
  const month = monthBucket("Asia/Tehran");

  // Simulate the free slot already consumed.
  await prisma.aiProgramUsage.create({
    data: { userId, phone, month, kind: "FREE", slot: 0, model: null, dedupeKey: `free:${phone}` },
  });
  const exhausted = await getAiQuotaStatus(userId);
  assert.equal(exhausted.canGenerate, false);
  assert.equal(exhausted.reason, "FREE_EXHAUSTED");
  assert.equal(exhausted.packRemaining, 0);

  // Purchase-equivalent: credit two pack slots for this month.
  const token = `test-${stamp}`;
  for (let i = 1; i <= 2; i += 1) {
    await prisma.aiProgramUsage.create({
      data: {
        userId,
        phone,
        month,
        kind: "PACK",
        slot: i,
        model: null,
        dedupeKey: `pack:${userId}:${month}:${token}:${i}`,
      },
    });
  }
  const withPack = await getAiQuotaStatus(userId);
  assert.equal(withPack.canGenerate, true);
  assert.equal(withPack.packCredits, 2);
  assert.equal(withPack.packRemaining, 2);

  // A successful build consumes exactly one pack slot (no subscription slots).
  const good = buildProgramJson();
  stubFetch(() => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) }));
  try {
    await generateProgramWithAi(userId, { replace: true });
  } finally {
    globalThis.fetch = realFetch;
  }

  const after = await getAiQuotaStatus(userId);
  assert.equal(after.packUsed, 1);
  assert.equal(after.packRemaining, 1);
  assert.equal(after.canGenerate, true);
  assert.equal(await prisma.aiProgramUsage.count({ where: { userId, kind: "PACK_USE" } }), 1);
  assert.equal(await prisma.aiProgramUsage.count({ where: { userId, kind: "SUBSCRIPTION" } }), 0);
});
