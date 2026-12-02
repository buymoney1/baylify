/* eslint-disable @typescript-eslint/no-explicit-any -- test harness uses loose Prisma payloads */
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
    /* no .env — rely on the ambient environment */
  }
}
loadEnv();

// Prisma-backed modules are imported dynamically inside before() so the client is
// created after DATABASE_URL is available.
let prisma: import("@prisma/client").PrismaClient;
let generateProgram: typeof import("../../lib/program-generator").generateProgram;
let materialize: typeof import("../../lib/programs").materializeSessionExercises;
let reschedule: typeof import("../../lib/programs").rescheduleActiveProgramWeekdays;
let getOverview: typeof import("../../lib/programs").getProgramOverview;
let saveSet: typeof import("../../lib/workout-session").saveSetForUser;
let deleteSet: typeof import("../../lib/workout-session").deleteSetForUser;
let completeSession: typeof import("../../lib/workout-session").completeSessionForUser;

const DAY = 86_400_000;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const atHour = (days: number, hour = 18) => {
  const d = dayStart(new Date(Date.now() + days * DAY));
  d.setHours(hour, 0, 0, 0);
  return d;
};

const stamp = Date.now();
let userId = "";
let otherUserId = "";
let mainProgramId = "";
let day0: any;

async function cleanupUser(id: string) {
  if (!id) return;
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

async function loadMainProgram() {
  const program = (await prisma.workoutProgram.findUnique({ where: { id: mainProgramId } }))!;
  const version = (await prisma.programVersion.findFirst({ where: { programId: mainProgramId } }))!;
  const days = await prisma.workoutDay.findMany({
    where: { programVersionId: version.id },
    orderBy: { dayNumber: "asc" },
    include: { exercises: { orderBy: { order: "asc" } } },
  });
  day0 = days[0];
  return { program, version, days };
}

async function newSession(programId: string, workoutDayId: string | null, status: any, scheduledAt: Date | null) {
  const s = await prisma.workoutSession.create({
    data: {
      userId,
      programId,
      programVersion: 1,
      workoutDayId,
      title: "T",
      status,
      scheduledAt,
      ...(status === "IN_PROGRESS" ? { startedAt: new Date(Date.now() - 60_000) } : {}),
    },
    select: { id: true },
  });
  return s.id;
}

before(async () => {
  const { PrismaClient } = await import("@prisma/client");
  prisma = new PrismaClient();
  ({ generateProgram } = await import("../../lib/program-generator"));
  ({
    materializeSessionExercises: materialize,
    rescheduleActiveProgramWeekdays: reschedule,
    getProgramOverview: getOverview,
  } = await import("../../lib/programs"));
  ({
    saveSetForUser: saveSet,
    deleteSetForUser: deleteSet,
    completeSessionForUser: completeSession,
  } = await import("../../lib/workout-session"));

  const user = await prisma.user.create({
    data: { name: "Exec Test", email: `extest-${stamp}@example.test`, phone: "0998" + String(stamp).slice(-7), isOnboarded: true },
    select: { id: true },
  });
  userId = user.id;
  await prisma.userProfile.create({
    data: {
      userId,
      goal: "MUSCLE_GAIN",
      trainingType: "BODYBUILDING",
      experienceLevel: "INTERMEDIATE",
      trainingLocation: "GYM",
      sessionsPerWeek: 4,
      sessionDurationMin: 90,
      preferredSplit: "AUTO",
    },
  });
  await prisma.onboardingResponse.create({ data: { userId, status: "COMPLETED", answers: { trainingDays: [0, 2, 3, 5] } } });
  const equip = ["BARBELL", "DUMBBELL", "BENCH_FLAT", "BENCH_ADJUSTABLE", "MACHINE", "SMITH_MACHINE", "CABLE", "PULL_UP_BAR", "PARALLEL_BARS", "BODYWEIGHT"];
  for (const e of equip) await prisma.userEquipment.create({ data: { userId, equipment: e as any } });

  const { programId } = await generateProgram(userId, { replace: true });
  mainProgramId = programId;
  await loadMainProgram();
  assert.ok(day0.exercises.length > 0, "generated program day has exercises");
});

after(async () => {
  await cleanupUser(userId).catch((e) => console.error("cleanup main", e));
  if (otherUserId) await cleanupUser(otherUserId).catch((e) => console.error("cleanup other", e));
  await prisma.$disconnect();
});

// ============================== SET LOGGING ==============================
test("set logging: validation, idempotency, completedAt rules", async () => {
  const sid = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await materialize(sid, day0.id, userId);
  const ses = await prisma.sessionExercise.findMany({
    where: { sessionId: sid },
    orderBy: { order: "asc" },
    include: { sets: { orderBy: { setNumber: "asc" } } },
  });
  assert.equal(ses.length, day0.exercises.length, "materialized all program exercises");
  const se = ses[0];
  const no = se.sets[0].setNumber;

  const ok = await saveSet(userId, { sessionExerciseId: se.id, setNumber: no, weightKg: 40, reps: 10, rir: 2, isCompleted: true, setType: "NORMAL" });
  assert.ok(ok.ok, "save new set ok");
  const row1 = await prisma.setLog.findUnique({ where: { sessionExerciseId_setNumber: { sessionExerciseId: se.id, setNumber: no } } });
  assert.equal(row1?.weightKg, 40);
  const stampAt = row1!.completedAt!;
  assert.ok(stampAt, "completedAt stamped");

  await new Promise((r) => setTimeout(r, 5));
  await saveSet(userId, { sessionExerciseId: se.id, setNumber: no, weightKg: 45, reps: 8, rir: 1, isCompleted: true, setType: "NORMAL" });
  const row2 = await prisma.setLog.findUnique({ where: { sessionExerciseId_setNumber: { sessionExerciseId: se.id, setNumber: no } } });
  assert.equal(row2?.weightKg, 45);
  assert.equal(row2?.completedAt?.getTime(), stampAt.getTime(), "editing completed set preserves completedAt");

  await saveSet(userId, { sessionExerciseId: se.id, setNumber: no, weightKg: 45, reps: 8, rir: 1, isCompleted: false, setType: "NORMAL" });
  const row3 = await prisma.setLog.findUnique({ where: { sessionExerciseId_setNumber: { sessionExerciseId: se.id, setNumber: no } } });
  assert.equal(row3?.completedAt, null, "unchecking clears completedAt");

  const no2 = se.sets[1]?.setNumber ?? se.sets[0].setNumber + 1;
  await Promise.all([
    saveSet(userId, { sessionExerciseId: se.id, setNumber: no2, weightKg: 50, reps: 5, rir: 0, isCompleted: true, setType: "NORMAL" }),
    saveSet(userId, { sessionExerciseId: se.id, setNumber: no2, weightKg: 50, reps: 5, rir: 0, isCompleted: true, setType: "NORMAL" }),
  ]);
  const cnt = await prisma.setLog.count({ where: { sessionExerciseId: se.id, setNumber: no2 } });
  assert.equal(cnt, 1, "concurrent saves create exactly one set row");

  const bad = async (label: string, input: any) => {
    const r = await saveSet(userId, { sessionExerciseId: se.id, ...input });
    assert.equal(r.ok, false, label);
  };
  await bad("negative weight rejected", { setNumber: no, weightKg: -5, reps: 5, rir: 1, isCompleted: true, setType: "NORMAL" });
  await bad("float reps rejected", { setNumber: no, weightKg: 10, reps: 5.5, rir: 1, isCompleted: true, setType: "NORMAL" });
  await bad("out-of-range RIR rejected", { setNumber: no, weightKg: 10, reps: 5, rir: 11, isCompleted: true, setType: "NORMAL" });
  await bad("invalid setType rejected", { setNumber: no, weightKg: 10, reps: 5, rir: 1, isCompleted: true, setType: "BOGUS" });
  await bad("non-boolean isCompleted rejected", { setNumber: no, weightKg: 10, reps: 5, rir: 1, isCompleted: "yes", setType: "NORMAL" });

  const del = await deleteSet(userId, { sessionExerciseId: se.id, setNumber: no2 });
  assert.ok(del.ok, "delete set ok");
  const del2 = await deleteSet(userId, { sessionExerciseId: se.id, setNumber: no2 });
  assert.ok(del2.ok, "delete missing set is idempotent");

  const sp = await newSession(mainProgramId, day0.id, "PLANNED", atHour(1));
  await materialize(sp, day0.id, userId);
  const spe = await prisma.sessionExercise.findFirst({ where: { sessionId: sp } });
  const rp = await saveSet(userId, { sessionExerciseId: spe!.id, setNumber: 1, weightKg: 10, reps: 5, rir: 1, isCompleted: true, setType: "NORMAL" });
  assert.equal(rp.ok, false, "save rejected on PLANNED session");

  const sc = await newSession(mainProgramId, day0.id, "CANCELLED", atHour(1));
  const sce = await prisma.sessionExercise.create({ data: { sessionId: sc, exerciseId: day0.exercises[0].exerciseId, order: 1, exerciseNameSnapshot: "x", restSeconds: 90 } });
  const rc = await saveSet(userId, { sessionExerciseId: sce.id, setNumber: 1, weightKg: 10, reps: 5, rir: 1, isCompleted: true, setType: "NORMAL" });
  assert.equal(rc.ok, false, "save rejected on CANCELLED session");
  const dc = await deleteSet(userId, { sessionExerciseId: sce.id, setNumber: 1 });
  assert.equal(dc.ok, false, "delete rejected on CANCELLED session");
});

// ============================== COMPLETION + endedEarly ==============================
test("completion: status, startedAt, duration, endedEarly semantics, concurrency", async () => {
  const sf = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await materialize(sf, day0.id, userId);
  const exAll = await prisma.sessionExercise.findMany({ where: { sessionId: sf }, include: { sets: true } });
  for (const ex of exAll) {
    for (const s of ex.sets) {
      await saveSet(userId, { sessionExerciseId: ex.id, setNumber: s.setNumber, weightKg: 20, reps: 8, rir: 2, isCompleted: true, setType: s.setType as any });
    }
  }
  const cf = await completeSession(userId, sf);
  assert.ok(cf.ok, "complete full session ok");
  const full = await prisma.workoutSession.findUnique({ where: { id: sf } });
  assert.equal(full?.status, "COMPLETED");
  assert.ok(full?.startedAt, "completed session has non-null startedAt");
  assert.ok((full?.durationSeconds ?? -1) >= 0, "duration >= 0");
  assert.equal(full?.endedEarly, false, "fully completed → endedEarly false");
  const stamp0 = full!.completedAt!.getTime();
  await new Promise((r) => setTimeout(r, 5));
  await completeSession(userId, sf);
  const full2 = await prisma.workoutSession.findUnique({ where: { id: sf } });
  assert.equal(full2?.completedAt?.getTime(), stamp0, "re-complete preserves completedAt");

  const sp = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await materialize(sp, day0.id, userId);
  const firstEx = await prisma.sessionExercise.findFirst({ where: { sessionId: sp }, include: { sets: true } });
  assert.ok(firstEx);
  const oneWorking = firstEx!.sets.find((s) => s.setType !== "WARMUP")!;
  await saveSet(userId, { sessionExerciseId: sp, setNumber: oneWorking.setNumber, weightKg: 20, reps: 8, rir: 2, isCompleted: true, setType: "NORMAL" });
  await completeSession(userId, sp);
  const part = await prisma.workoutSession.findUnique({ where: { id: sp } });
  assert.equal(part?.endedEarly, true, "partial → endedEarly true");

  const sn = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await materialize(sn, day0.id, userId);
  await completeSession(userId, sn);
  const none = await prisma.workoutSession.findUnique({ where: { id: sn } });
  assert.equal(none?.endedEarly, true, "no completed sets → endedEarly true");

  const se0 = await newSession(mainProgramId, null, "IN_PROGRESS", atHour(0));
  await completeSession(userId, se0);
  const empty = await prisma.workoutSession.findUnique({ where: { id: se0 } });
  assert.equal(empty?.endedEarly, true, "empty session → endedEarly true");

  const spl = await newSession(mainProgramId, day0.id, "PLANNED", atHour(0));
  const cp = await completeSession(userId, spl);
  assert.ok(cp.ok, "completing PLANNED allowed");
  const planned = await prisma.workoutSession.findUnique({ where: { id: spl } });
  assert.ok(planned?.startedAt, "PLANNED→COMPLETED records startedAt");

  const scx = await newSession(mainProgramId, day0.id, "CANCELLED", atHour(0));
  const ccc = await completeSession(userId, scx);
  assert.equal(ccc.ok, false, "cannot complete CANCELLED");

  const scon = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await Promise.all([completeSession(userId, scon), completeSession(userId, scon)]);
  const con = await prisma.workoutSession.findUnique({ where: { id: scon } });
  assert.equal(con?.status, "COMPLETED", "concurrent completes → COMPLETED");
  assert.ok(con?.completedAt, "concurrent completes → completedAt present");
});

// ============================== MATERIALIZATION + PROGRESSION ==============================
test("materialization: idempotent, frozen COMPLETED, ownership, added movement", async () => {
  const s1 = await newSession(mainProgramId, day0.id, "PLANNED", atHour(3));
  await materialize(s1, day0.id, userId);
  const a = await prisma.sessionExercise.count({ where: { sessionId: s1 } });
  const logsA = await prisma.setLog.count({ where: { sessionExercise: { sessionId: s1 } } });
  await materialize(s1, day0.id, userId);
  const b = await prisma.sessionExercise.count({ where: { sessionId: s1 } });
  const logsB = await prisma.setLog.count({ where: { sessionExercise: { sessionId: s1 } } });
  assert.equal(a, b, "repeat materialization keeps exercise count");
  assert.equal(logsA, logsB, "repeat materialization keeps set-log count (no inflation)");

  const s2 = await newSession(mainProgramId, day0.id, "PLANNED", atHour(3));
  await Promise.all([materialize(s2, day0.id, userId), materialize(s2, day0.id, userId)]);
  const rows = await prisma.sessionExercise.findMany({ where: { sessionId: s2 }, select: { exerciseId: true } });
  const uniq = new Set(rows.map((r) => r.exerciseId));
  assert.equal(uniq.size, rows.length, "concurrent materialization has no duplicate rows");

  const s3 = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await materialize(s3, day0.id, userId);
  const snapshot = await prisma.sessionExercise.findMany({ where: { sessionId: s3 }, select: { id: true } });
  await completeSession(userId, s3);
  const d0ex = await prisma.programExercise.findFirst({ where: { workoutDayId: day0.id }, orderBy: { order: "asc" } });
  await prisma.programExercise.update({ where: { id: d0ex!.id }, data: { sets: (d0ex!.sets ?? 1) + 2 } });
  await materialize(s3, day0.id, userId);
  const snapshot2 = await prisma.sessionExercise.findMany({ where: { sessionId: s3 }, select: { id: true } });
  assert.equal(snapshot2.length, snapshot.length, "COMPLETED session not recomputed");
  assert.deepEqual(snapshot2.map((s) => s.id).sort(), snapshot.map((s) => s.id).sort(), "COMPLETED session exercises unchanged");
  await prisma.programExercise.update({ where: { id: d0ex!.id }, data: { sets: d0ex!.sets } });

  const s4 = await newSession(mainProgramId, day0.id, "PLANNED", atHour(4));
  await materialize(s4, day0.id, userId);
  const before = await prisma.sessionExercise.count({ where: { sessionId: s4 } });
  const template = await prisma.programExercise.findFirst({ where: { workoutDayId: day0.id }, orderBy: { order: "desc" } });
  const dup = await prisma.programExercise.create({
    data: {
      workoutDayId: day0.id,
      exerciseId: template!.exerciseId,
      order: (template!.order ?? 0) + 1,
      sets: template!.sets,
      repMin: template!.repMin,
      repMax: template!.repMax,
      restSeconds: template!.restSeconds,
      progressionRule: template!.progressionRule as any,
    },
  });
  await materialize(s4, day0.id, userId);
  const afterCount = await prisma.sessionExercise.count({ where: { sessionId: s4 } });
  assert.equal(afterCount, before + 1, "added movement materializes into PLANNED session");
  await prisma.programExercise.delete({ where: { id: dup.id } });

  const other = await prisma.user.create({
    data: { name: "Other", email: `extest-other-${stamp}@example.test`, phone: "0997" + String(stamp).slice(-7) },
    select: { id: true },
  });
  otherUserId = other.id;
  const sOwn = await newSession(mainProgramId, day0.id, "IN_PROGRESS", atHour(0));
  await materialize(sOwn, day0.id, otherUserId);
  const ownCount = await prisma.sessionExercise.count({ where: { sessionId: sOwn } });
  assert.equal(ownCount, 0, "materialization for non-owner is a no-op");
});

test("progression: repeated materialization does not compound the suggested load", async () => {
  const pe = await prisma.programExercise.findFirst({ where: { workoutDayId: day0.id }, orderBy: { order: "asc" } });
  assert.ok(pe);
  await prisma.programExercise.update({
    where: { id: pe!.id },
    data: { repMin: 8, repMax: 10, progressionRule: { type: "double", weeklyLoadPct: 2.5, deloadWeek: 8, cycleWeeks: 8 } },
  });

  const pastSid = await newSession(mainProgramId, day0.id, "COMPLETED", new Date(Date.now() - 10 * DAY));
  const pastSe = await prisma.sessionExercise.create({
    data: { sessionId: pastSid, exerciseId: pe!.exerciseId, order: 1, exerciseNameSnapshot: "past", targetSets: 3, targetRepMin: 8, targetRepMax: 10, restSeconds: 90 },
  });
  await prisma.setLog.create({
    data: { sessionExerciseId: pastSe.id, setNumber: 1, setType: "NORMAL", isCompleted: true, weightKg: 100, reps: 10, rir: 2, completedAt: new Date(Date.now() - 10 * DAY) },
  });

  const futSid = await newSession(mainProgramId, day0.id, "PLANNED", atHour(7));
  await materialize(futSid, day0.id, userId);
  const se1 = await prisma.sessionExercise.findFirst({
    where: { sessionId: futSid, exerciseId: pe!.exerciseId },
    include: { sets: { orderBy: { setNumber: "asc" } } },
  });
  assert.ok(se1, "future session has the exercise");
  const working1 = se1!.sets.filter((s) => s.setType !== "WARMUP");
  const w1 = working1[0]?.weightKg ?? null;
  assert.ok(w1 != null, "suggested load is applied from real history");

  await materialize(futSid, day0.id, userId);
  const se2 = await prisma.sessionExercise.findFirst({
    where: { sessionId: futSid, exerciseId: pe!.exerciseId },
    include: { sets: { orderBy: { setNumber: "asc" } } },
  });
  const working2 = se2!.sets.filter((s) => s.setType !== "WARMUP");
  const w2 = working2[0]?.weightKg ?? null;
  assert.equal(working2.length, working1.length, "no extra working sets on re-materialize");
  assert.equal(w2, w1, "suggested load is stable (does not compound) on re-materialize");

  await prisma.programExercise.update({
    where: { id: pe!.id },
    data: { repMin: pe!.repMin, repMax: pe!.repMax, progressionRule: pe!.progressionRule as any },
  });
});

// ============================== RESCHEDULE ==============================
test("reschedule: pins weekdays, preserves history, converges, clears run tags", async () => {
  const { programId } = await generateProgram(userId, { replace: true });
  mainProgramId = programId;
  const fresh = await loadMainProgram();
  const trainingCount = fresh.days.filter((d: any) => !d.isRestDay).length;
  assert.equal(trainingCount, 4, "fresh program has 4 training days");

  const desired = [0, 1, 3, 4];
  const r1 = await reschedule(userId, desired);
  assert.ok(r1.rescheduled, "reschedule returns true");

  const versionRow = await prisma.programVersion.findFirst({ where: { programId } });
  const daysAfter = await prisma.workoutDay.findMany({ where: { programVersionId: versionRow!.id }, orderBy: { dayNumber: "asc" } });
  const pinned = daysAfter.map((d) => d.weekday).filter((w) => w != null).sort((a, b) => (a as number) - (b as number));
  assert.deepEqual(pinned, desired, "training days pinned to requested weekdays");

  const planned = await prisma.workoutSession.findMany({ where: { userId, programId, status: "PLANNED" } });
  assert.ok(planned.length > 0, "future sessions rebuilt");
  const sessWeekdays = new Set(planned.map((s) => (s.scheduledAt!.getDay() + 1) % 7));
  assert.ok([...sessWeekdays].every((w) => desired.includes(w)), "all sessions land on requested weekdays");
  assert.ok(planned.every((s) => s.scheduleRunId == null), "run tags cleared after success");
  const keys = planned.map((s) => `${s.workoutDayId}|${s.scheduledAt!.getTime()}`);
  assert.equal(new Set(keys).size, keys.length, "no duplicate planned sessions");

  const completed = planned[0];
  await prisma.workoutSession.update({ where: { id: completed.id }, data: { status: "COMPLETED", completedAt: new Date() } });
  const inProg = planned[1];
  await prisma.workoutSession.update({ where: { id: inProg.id }, data: { status: "IN_PROGRESS", startedAt: new Date() } });
  const inProgAt = inProg.scheduledAt!.getTime();
  await reschedule(userId, [0, 2, 4, 5]);
  const completedStill = await prisma.workoutSession.findUnique({ where: { id: completed.id } });
  const inProgStill = await prisma.workoutSession.findUnique({ where: { id: inProg.id } });
  assert.equal(completedStill?.status, "COMPLETED", "COMPLETED preserved");
  assert.equal(inProgStill?.status, "IN_PROGRESS", "IN_PROGRESS still running");
  assert.equal(inProgStill?.scheduledAt?.getTime(), inProgAt, "IN_PROGRESS time untouched");

  await Promise.all([reschedule(userId, [1, 2, 3, 4]), reschedule(userId, [1, 2, 3, 4])]);
  const afterConcurrent = await prisma.workoutSession.findMany({ where: { userId, programId, status: "PLANNED" } });
  const ck = afterConcurrent.map((s) => `${s.workoutDayId}|${s.scheduledAt!.getTime()}`);
  assert.equal(new Set(ck).size, ck.length, "concurrent reschedule → no duplicate sessions");

  const someDay = daysAfter.find((d) => !d.isRestDay)!;
  const stale = await prisma.workoutSession.create({
    data: { userId, programId, programVersion: 1, workoutDayId: someDay.id, title: "stale", status: "PLANNED", scheduledAt: atHour(5), scheduleRunId: "dead-run" },
    select: { id: true },
  });
  await reschedule(userId, [1, 2, 3, 4]);
  const staleStill = await prisma.workoutSession.findUnique({ where: { id: stale.id } });
  assert.equal(staleStill, null, "stale tagged session purged on next run");
  const taggedLeft = await prisma.workoutSession.count({ where: { programId, status: "PLANNED", scheduleRunId: { not: null } } });
  assert.equal(taggedLeft, 0, "no tagged rows remain after a completed run");

  const sixWeeksAgo = new Date(Date.now() - 6 * 7 * DAY);
  const eightWeeksEnd = new Date(sixWeeksAgo.getTime() + 8 * 7 * DAY);
  await prisma.workoutProgram.update({ where: { id: programId }, data: { startDate: dayStart(sixWeeksAgo), endDate: dayStart(eightWeeksEnd) } });
  await reschedule(userId, [0, 2, 4, 5]);
  const mid = await prisma.workoutSession.findMany({ where: { userId, programId, status: "PLANNED" } });
  assert.ok(mid.every((s) => s.scheduledAt!.getTime() <= dayStart(eightWeeksEnd).getTime() + DAY), "mid-program reschedule does not extend past end");
  assert.ok(mid.length <= 16, "mid-program does not balloon session count");
});

// ============================== TIMEZONE-AWARE SCHEDULING ==============================
test("scheduling honours the user's timezone (18:00 local)", async () => {
  await prisma.userPreference.upsert({
    where: { userId },
    create: { userId, timeZone: "Asia/Tehran" },
    update: { timeZone: "Asia/Tehran" },
  });
  const { programId } = await generateProgram(userId, { replace: true });
  mainProgramId = programId;
  const scheduled = await prisma.workoutSession.findMany({ where: { userId, programId, status: "PLANNED" }, select: { scheduledAt: true }, take: 5 });
  assert.ok(scheduled.length > 0, "generated future sessions exist");
  const { getZonedParts } = await import("../../lib/timezone");
  for (const s of scheduled) {
    const p = getZonedParts(s.scheduledAt!, "Asia/Tehran");
    assert.equal(p.hour, 18, "session is at 18:00 Tehran local time");
  }
});

// ============================== OVERVIEW ==============================
test("getProgramOverview exposes time + completion progress", async () => {
  const ov = await getOverview(userId);
  assert.ok(ov.active, "overview has an active program");
  assert.equal(typeof ov.active!.timeProgressPercent, "number");
  assert.equal(typeof ov.active!.workoutCompletionPercent, "number");
  assert.ok(ov.active!.workoutCompletionPercent >= 0 && ov.active!.workoutCompletionPercent <= 100, "completion percent in 0..100");
  assert.equal(typeof ov.active!.sessionsCompleted, "number");
  assert.equal(typeof ov.active!.sessionsDue, "number");
});
