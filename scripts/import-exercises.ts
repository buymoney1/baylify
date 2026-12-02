/**
 * Import the hasaneyldrm/exercises-dataset into the Exercise collection.
 *
 * Usage: npx tsx scripts/import-exercises.ts
 *
 * - Reads prisma/data/exercises.json (downloads from jsDelivr if missing).
 * - Idempotent: upserts by `sourceRecordKey` ("hasaneyldrm:<id>").
 * - Re-running refreshes source fields but preserves curated fields.
 * - Writes an ExerciseImportLog and prints a summary.
 * - Media: only references are stored. Gym visual media requires a separate
 *   commercial license, so mediaLicenseStatus = COMMERCIAL_LICENSE_REQUIRED.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import type { EquipmentType, ExerciseCategory, MuscleGroup, Prisma } from "@prisma/client";

const DATASET_URL =
  "https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/data/exercises.json";
const LOCAL_PATH = path.join(
  process.cwd(),
  "exercises-dataset-main",
  "exercises-dataset-main",
  "data",
  "exercises.json",
);
const MEDIA_LICENSE_NOTE =
  "Media © Gym visual. Commercial reuse requires a separate Gym visual license; files are not hosted by Bylify.";

/** Map a dataset media path (e.g. "images/0001-x.jpg") to the app media route. */
function mediaUrl(rawPath: string | null | undefined): string | null {
  if (!rawPath || typeof rawPath !== "string") return null;
  const clean = rawPath.replace(/^\/+/, "");
  return `/media/${clean}`;
}

type RawExercise = {
  id: string;
  name: string;
  category: string;
  body_part: string;
  equipment: string;
  instructions: Record<string, string>;
  instruction_steps: Record<string, string[]>;
  muscle_group: string;
  secondary_muscles: string[];
  target: string;
  media_id: string;
  image: string;
  gif_url: string;
  attribution: string;
  created_at: string;
};

const TARGET_MAP: Record<string, MuscleGroup> = {
  abductors: "ABDUCTORS",
  abs: "ABS",
  adductors: "ADDUCTORS",
  biceps: "BICEPS",
  calves: "CALVES",
  "cardiovascular system": "FULL_BODY",
  chest: "CHEST",
  delts: "SHOULDERS",
  forearms: "FOREARMS",
  glutes: "GLUTES",
  hamstrings: "HAMSTRINGS",
  "hip flexors": "HIP_FLEXORS",
  lats: "LATS",
  "levator scapulae": "TRAPS",
  "lower back": "LOWER_BACK",
  neck: "TRAPS",
  pectorals: "CHEST",
  quads: "QUADRICEPS",
  "serratus anterior": "SERRATUS",
  spine: "LOWER_BACK",
  traps: "TRAPS",
  triceps: "TRICEPS",
  "upper back": "UPPER_BACK",
};
const EQUIP_MAP: Record<string, EquipmentType[]> = {
  "body weight": ["BODYWEIGHT"],
  assisted: ["MACHINE"],
  band: ["RESISTANCE_BAND"],
  barbell: ["BARBELL"],
  "bosu ball": ["OTHER"],
  cable: ["CABLE"],
  dumbbell: ["DUMBBELL"],
  "elliptical machine": ["MACHINE"],
  "ez barbell": ["BARBELL"],
  hammer: ["OTHER"],
  kettlebell: ["KETTLEBELL"],
  "leverage machine": ["MACHINE"],
  "medicine ball": ["OTHER"],
  "olympic barbell": ["BARBELL"],
  "resistance band": ["RESISTANCE_BAND"],
  roller: ["OTHER"],
  rope: ["OTHER"],
  "skierg machine": ["MACHINE"],
  "sled machine": ["MACHINE"],
  "smith machine": ["SMITH_MACHINE"],
  "stability ball": ["OTHER"],
  "stationary bike": ["OTHER"],
  "stepmill machine": ["MACHINE"],
  tire: ["OTHER"],
  "trap bar": ["BARBELL"],
  "upper body ergometer": ["OTHER"],
  weighted: ["WEIGHTED_BELT"],
  "wheel roller": ["OTHER"],
};

const CALI_KEYWORDS = [
  "pull-up",
  "pull up",
  "chin-up",
  "chin up",
  "push-up",
  "push up",
  "dip",
  "muscle-up",
  "muscle up",
  "handstand",
  "planche",
  "front lever",
  "back lever",
  "pistol squat",
  "dragon flag",
  "l-sit",
  "l sit",
  "hollow body",
  "hollow hold",
  "pike push",
  "bridge",
  "skin the cat",
  "human flag",
  "shrimp squat",
  "archer",
  "pseudo planche",
  "ring",
  "inverted row",
  "nordic",
  "crow pose",
  "elbow lever",
  "headstand",
  "superman",
  "typewriter",
  "australian pull",
];

function mapTargets(values: string[]): MuscleGroup[] {
  const out = new Set<MuscleGroup>();
  for (const value of values) {
    const mapped = TARGET_MAP[value?.toLowerCase?.() ?? ""];
    if (mapped) out.add(mapped);
  }
  return Array.from(out);
}

function mapEquipment(value: string): EquipmentType[] {
  return EQUIP_MAP[value?.toLowerCase?.() ?? ""] ?? [];
}

function detectCalisthenics(name: string): { isCalisthenics: boolean; tags: string[] } {
  const lower = name.toLowerCase();
  const tags = CALI_KEYWORDS.filter((k) => lower.includes(k));
  return { isCalisthenics: tags.length > 0, tags };
}

function buildSearchText(raw: RawExercise): string {
  return [
    raw.name,
    raw.target,
    raw.muscle_group,
    raw.body_part,
    raw.equipment,
    raw.category,
    ...(raw.secondary_muscles ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function slugify(name: string, id: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "exercise"}-${id}`;
}
async function loadDataset(): Promise<RawExercise[]> {
  if (fs.existsSync(LOCAL_PATH)) {
    console.log("Reading local dataset:", LOCAL_PATH);
    return JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8")) as RawExercise[];
  }
  console.log("Downloading dataset from jsDelivr…");
  const res = await fetch(DATASET_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const text = await res.text();
  fs.mkdirSync(path.dirname(LOCAL_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_PATH, text);
  return JSON.parse(text) as RawExercise[];
}

function validate(raw: RawExercise): string | null {
  if (!raw || typeof raw !== "object") return "not an object";
  if (!/^\d{4}$/.test(String(raw.id))) return "invalid id";
  if (typeof raw.name !== "string" || !raw.name.trim()) return "missing name";
  if (typeof raw.body_part !== "string") return "missing body_part";
  if (typeof raw.equipment !== "string") return "missing equipment";
  if (!raw.instructions || typeof raw.instructions !== "object") return "missing instructions";
  if (!raw.instruction_steps || typeof raw.instruction_steps !== "object")
    return "missing instruction_steps";
  return null;
}

function buildCreateData(raw: RawExercise): Prisma.ExerciseCreateInput {
  const primary = mapTargets([raw.target]);
  const secondary = mapTargets(raw.secondary_muscles ?? []);
  const equipment = mapEquipment(raw.equipment);
  const { isCalisthenics, tags } = detectCalisthenics(raw.name);
  const isCardio = raw.body_part === "cardio" || raw.target === "cardiovascular system";
  const category: ExerciseCategory = isCardio
    ? "CARDIO"
    : isCalisthenics
      ? "CALISTHENICS"
      : "STRENGTH";
  const searchText = buildSearchText(raw);

  return {
    source: "HASANEYELDRM",
    sourceExerciseId: raw.id,
    sourceRecordKey: `hasaneyldrm:${raw.id}`,
    slug: slugify(raw.name, raw.id),
    name: raw.name,
    nameFa: null,
    aliases: [],
    description: null,
    category,
    sourceCategory: raw.category,
    bodyPart: raw.body_part,
    targetRaw: raw.target,
    muscleGroupRaw: raw.muscle_group,
    primaryMuscles: primary,
    secondaryMuscles: secondary,
    equipment,
    sourceEquipment: raw.equipment,
    isBodyweight: raw.equipment === "body weight",
    isUnilateral: false,
    isCalisthenics,
    calisthenicsTags: tags,
    isCompound: secondary.length >= 2,
    instructions: raw.instructions as Prisma.InputJsonValue,
    instructionSteps: raw.instruction_steps as Prisma.InputJsonValue,
    imageUrl: mediaUrl(raw.image),
    gifUrl: mediaUrl(raw.gif_url),
    mediaId: raw.media_id ?? null,
    mediaAttribution: raw.attribution || "© Gym visual — https://gymvisual.com/",
    mediaLicenseStatus: "COMMERCIAL_LICENSE_REQUIRED",
    mediaLicenseNotes: MEDIA_LICENSE_NOTE,
    searchText,
  };
}

function buildUpdateData(raw: RawExercise): Prisma.ExerciseUpdateInput {
  const primary = mapTargets([raw.target]);
  const secondary = mapTargets(raw.secondary_muscles ?? []);
  const equipment = mapEquipment(raw.equipment);
  return {
    name: raw.name,
    sourceCategory: raw.category,
    bodyPart: raw.body_part,
    targetRaw: raw.target,
    muscleGroupRaw: raw.muscle_group,
    primaryMuscles: primary,
    secondaryMuscles: secondary,
    equipment,
    sourceEquipment: raw.equipment,
    isBodyweight: raw.equipment === "body weight",
    isCompound: secondary.length >= 2,
    instructions: raw.instructions as Prisma.InputJsonValue,
    instructionSteps: raw.instruction_steps as Prisma.InputJsonValue,
    imageUrl: mediaUrl(raw.image),
    gifUrl: mediaUrl(raw.gif_url),
    mediaId: raw.media_id ?? null,
    mediaAttribution: raw.attribution || "© Gym visual — https://gymvisual.com/",
    mediaLicenseStatus: "COMMERCIAL_LICENSE_REQUIRED",
    mediaLicenseNotes: MEDIA_LICENSE_NOTE,
    searchText: buildSearchText(raw),
  };
}
async function main() {
  const prisma = new PrismaClient();
  const startedAt = new Date();
  const dataset = await loadDataset();
  console.log(`Dataset records: ${dataset.length}`);

  const log = await prisma.exerciseImportLog.create({
    data: { source: "HASANEYELDRM", status: "RUNNING", total: dataset.length },
  });

  let created = 0;
  let updated = 0;
  let failed = 0;
  let skipped = 0;
  const errors: { id: string; error: string }[] = [];
  const seen = new Set<string>();

  // One query to know which records already exist (idempotent re-runs).
  const existingRows = await prisma.exercise.findMany({
    where: { source: "HASANEYELDRM" },
    select: { sourceRecordKey: true },
  });
  const existingKeys = new Set(existingRows.map((r) => r.sourceRecordKey));
  console.log(`Already in DB: ${existingKeys.size}`);

  const CHUNK = 20;
  for (let i = 0; i < dataset.length; i += CHUNK) {
    const slice = dataset.slice(i, i + CHUNK);
    await Promise.all(
      slice.map(async (raw) => {
        const invalid = validate(raw);
        if (invalid) {
          failed += 1;
          errors.push({ id: String(raw?.id ?? "?"), error: invalid });
          return;
        }
        if (seen.has(raw.id)) {
          skipped += 1;
          return;
        }
        seen.add(raw.id);

        const key = `hasaneyldrm:${raw.id}`;
        try {
          if (existingKeys.has(key)) {
            await prisma.exercise.update({
              where: { sourceRecordKey: key },
              data: buildUpdateData(raw),
            });
            updated += 1;
          } else {
            await prisma.exercise.create({ data: buildCreateData(raw) });
            created += 1;
          }
        } catch (error) {
          failed += 1;
          const message = error instanceof Error ? error.message : String(error);
          if (errors.length < 50) errors.push({ id: raw.id, error: message.slice(0, 200) });
        }
      }),
    );
    console.log(`  …${Math.min(i + CHUNK, dataset.length)}/${dataset.length}`);
  }

  const status = failed === 0 ? "SUCCEEDED" : created + updated > 0 ? "SUCCEEDED" : "FAILED";
  await prisma.exerciseImportLog.update({
    where: { id: log.id },
    data: {
      status,
      created,
      updated,
      skipped,
      failed,
      errors: errors.length ? (errors as unknown as Prisma.InputJsonValue) : undefined,
      finishedAt: new Date(),
    },
  });

  const total = await prisma.exercise.count();
  console.log("\n=== Import summary ===");
  console.log(`Detected: ${dataset.length}`);
  console.log(`Created:  ${created}`);
  console.log(`Updated:  ${updated}`);
  console.log(`Skipped:  ${skipped}`);
  console.log(`Failed:   ${failed}`);
  console.log(`Total exercises in DB: ${total}`);
  if (errors.length) console.log("Sample errors:", errors.slice(0, 10));
  console.log(`Duration: ${((Date.now() - startedAt.getTime()) / 1000).toFixed(1)}s`);

  await prisma.$disconnect();
  if (status === "FAILED") process.exit(1);
}

main().catch((error) => {
  console.error("Import crashed:", error);
  process.exit(1);
});
