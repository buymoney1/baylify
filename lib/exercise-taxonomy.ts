/**
 * Exercise taxonomy — derives the semantic attributes the raw dataset does not
 * provide.
 *
 * The imported hasaneyldrm dataset only ships `name`, `primaryMuscles`,
 * `secondaryMuscles`, `equipment`, `category`, `isCompound`, `isBodyweight` and
 * `isCalisthenics`. Fields like `difficulty`, `mechanic`, `forceType`,
 * `defaultSets` / `defaultRep*` are NULL for every row (verified against the DB).
 * The program engine therefore derives movement pattern, force type, difficulty
 * and joint stress heuristically from the name, muscles, equipment and flags.
 *
 * This module is intentionally PURE (no prisma import) so it can be unit-tested
 * and reused by the generator, the validator and the session materializer.
 */
import type {
  EquipmentType,
  ExerciseCategory,
  MuscleGroup,
  PainArea,
} from "@prisma/client";
import { muscleFa, musclesFa } from "./labels";

/** Everything the taxonomy needs from an Exercise row. */
export type TaxonomyInput = {
  name: string;
  nameFa?: string | null;
  slug?: string | null;
  category: ExerciseCategory;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment: EquipmentType[];
  isCompound: boolean;
  isBodyweight: boolean;
  isCalisthenics: boolean;
  isUnilateral?: boolean;
};

export type MovementPattern =
  | "PUSH_H"
  | "PUSH_V"
  | "PULL_H"
  | "PULL_V"
  | "SQUAT"
  | "HINGE"
  | "LUNGE"
  | "CARRY"
  | "CORE"
  | "ISOLATION"
  | "OTHER";

export type Joint = "shoulder" | "elbow" | "wrist" | "neck" | "upperBack" | "lowerBack" | "hip" | "knee" | "ankle";

export type DerivedDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";

/** Convert the derived/DB difficulty to the engine's coarse scale. */
const DIFFICULTY_ORDER: Record<string, number> = {
  BEGINNER: 0,
  INTERMEDIATE: 1,
  ADVANCED: 2,
  EXPERT: 2,
};

// ---------------------------------------------------------------------------
// Keyword banks
// ---------------------------------------------------------------------------

const CARRY_RE = /(carry|farmer|suitcase|waiter walk|overhead walk|yoke walk)/i;
const HINGE_RE =
  /(deadlift|romanian|\brdl\b|stiff[- ]?leg|good morning|hip thrust|glute bridge|hip extension|back extension|hyper[- ]?extension|kettlebell swing|\bswing\b|\bclean\b|\bsnatch\b|nordic|glute ham|reverse hyper)/i;
const LUNGE_RE = /(lunge|split squat|bulgarian|step[- ]?up|walking lunge|skater squat)/i;
const SQUAT_RE = /(squat|leg press|hack|sissy|wall sit|hackenschmidt)/i;
const PULL_V_RE = /(pull[- ]?up|chin[- ]?up|pulldown|pull[- ]?down|lat pull|muscle[- ]?up)/i;
const PULL_H_RE = /(row|face pull|seal row|t[- ]?bar|pendlay|meadows|chest supported|bent[- ]?over|inverted row|australian pull)/i;
const PUSH_H_RE = /(bench press|chest press|push[- ]?up|pushup|push up|pec deck|chest fly|floor press|\bdip\b|svend|chest push)/i;
const PUSH_V_RE = /(overhead press|shoulder press|military press|push press|arnold press|pike push|handstand push|landmine press|z press|seated press|jerk)/i;
const CORE_RE =
  /(crunch|sit[- ]?up|plank|leg raise|knee raise|twist|russian|wood ?chop|hollow|dead bug|mountain climber|ab rollout|ab wheel|rollout|toe touch|side bend|\babs?\b|oblique|pallof|bird dog|flutter|bicycle|v[- ]?up|hanging|dragon flag|l[- ]?sit)/i;
const ISOLATION_RE =
  /(curl|extension|raise|fly|flye|pushdown|kick[- ]?back|shrug|abduction|adduction|calf|pec deck|concentration|triceps|biceps|wrist|forearm|pullover)/i;

const ADVANCED_RE =
  /(one[- ]arm|single[- ]arm|one[- ]leg|single[- ]leg|pistol|dragon|planche|handstand|muscle[- ]?up|front lever|back lever|human flag|nordic|shrimp|skin the cat|elbow lever|gator|90\/90|behind the neck|overhead squat|depth jump|snatch|clean and (jerk|press)|jerk|archer|typewriter|inverted|headstand|iron cross|maltese|ring|v[- ]?sit|\blever\b|plyo|jump)/i;
const BEGINNER_RE =
  /(assisted|machine|seated|band|lying|wall|incline push|knee push|supported|two legs|both legs|close[- ]grip push|smith|cable|sled|hold|stretch)/i;
const BASIC_BW_RE =
  /(push[- ]?up|pushup|squat|plank|crunch|sit[- ]?up|lunge|glute bridge|superman|bird dog|wall sit|step[- ]?up|jumping jack|air bike)/i;
const PLYOMETRIC_RE = /(jump|hop|bound|leap|skip|depth|plyo|clap)/i;
const UNILATERAL_RE =
  /(one[- ]arm|one[- ]leg|single[- ]arm|single[- ]leg|unilateral|pistol|bulgarian|split squat|lunge|step[- ]?up|skater|archer|side plank|bird dog|suitcase|waiter walk)/i;
const ISOMETRIC_RE = /(plank|hold|wall sit|isometric|l[- ]?sit|hollow hold|dead hang|static|superman hold|farmer hold)/i;
/** Movements that historically load sensitive joints heavily (shoulder, low back, knee, wrist). */
const HIGH_SHEAR_RE =
  /(behind the neck|upright row|good morning|stiff[- ]?leg|jefferson|sissy squat|hack squat|overhead squat|deep squat|jump|plyo|snatch|clean|jerk|dip|muscle[- ]?up|handstand|planche|front lever|back lever|nordic|pistol|dragon flag)/i;

/**
 * Pure Olympic weightlifting / maximal-skill lifts. These are highly technical and
 * explosive; for general hypertrophy/fat-loss/fitness goals they are a poor fit and
 * should only appear when the athlete explicitly targets skill or performance.
 */
const OLYMPIC_RE =
  /(\bsnatch\b|\bpower snatch\b|\bhang snatch\b|\bclean\b|clean and|\bpower clean\b|\bhang clean\b|\bsquat clean\b|\bjerk\b|split jerk|overhead squat|snatch[- ]?grip|high pull)/i;

/** Names that look like off-target / unorthodox dataset entries. */
const UNORTHODOX_RE =
  /(on smith|smith[ -]*(machine )?(crunch|ab|sit-?up)|around the world|\b21s\b|behind the back|jefferson curl|اسمیت[\s\S]{0,12}(شکم|کرانچ)|(شکم|کرانچ)[\s\S]{0,12}اسمیت|پشت گردن)/i;

// ---------------------------------------------------------------------------
// Pattern derivation
// ---------------------------------------------------------------------------

const PUSH_MUSCLES = new Set<MuscleGroup>(["CHEST", "UPPER_CHEST", "LOWER_CHEST"]);
const SHOULDER_MUSCLES = new Set<MuscleGroup>(["SHOULDERS", "FRONT_DELTS", "SIDE_DELTS", "REAR_DELTS"]);
const PULL_MUSCLES = new Set<MuscleGroup>(["BACK", "LATS", "UPPER_BACK", "TRAPS"]);
const CORE_MUSCLES = new Set<MuscleGroup>(["ABS", "OBLIQUES", "HIP_FLEXORS"]);

function muscleDefaultPattern(ex: TaxonomyInput): MovementPattern {
  const m = ex.primaryMuscles[0] ?? "FULL_BODY";
  if (PUSH_MUSCLES.has(m)) return "PUSH_H";
  if (SHOULDER_MUSCLES.has(m)) return ex.isCompound ? "PUSH_V" : "ISOLATION";
  if (m === "TRICEPS") return ex.isCompound ? "PUSH_H" : "ISOLATION";
  if (m === "BICEPS" || m === "FOREARMS") return "ISOLATION";
  if (PULL_MUSCLES.has(m)) return ex.isCompound ? "PULL_V" : "ISOLATION";
  if (m === "LOWER_BACK") return "HINGE";
  if (m === "QUADRICEPS") return "SQUAT";
  if (m === "HAMSTRINGS" || m === "GLUTES") return "HINGE";
  if (m === "CALVES" || m === "ADDUCTORS" || m === "ABDUCTORS") return "ISOLATION";
  if (CORE_MUSCLES.has(m)) return "CORE";
  if (m === "SERRATUS") return "PUSH_H";
  return "OTHER";
}

export function derivePattern(ex: TaxonomyInput): MovementPattern {
  const override = overrideFor(ex);
  if (override?.pattern) return override.pattern;
  const name = ex.name;
  if (CARRY_RE.test(name)) return "CARRY";
  if (HINGE_RE.test(name)) return "HINGE";
  if (LUNGE_RE.test(name)) return "LUNGE";
  if (SQUAT_RE.test(name)) return "SQUAT";
  if (PULL_V_RE.test(name)) return "PULL_V";
  if (PULL_H_RE.test(name)) return "PULL_H";
  if (PUSH_H_RE.test(name)) return "PUSH_H";
  if (PUSH_V_RE.test(name)) return "PUSH_V";
  if (CORE_RE.test(name)) return "CORE";
  // Pure isolation moves (curls, raises, extensions, calf work, …).
  if (!ex.isCompound && ISOLATION_RE.test(name)) return "ISOLATION";
  return muscleDefaultPattern(ex);
}

export function isPushPattern(p: MovementPattern): boolean {
  return p === "PUSH_H" || p === "PUSH_V";
}
export function isPullPattern(p: MovementPattern): boolean {
  return p === "PULL_H" || p === "PULL_V";
}
export function isLegPattern(p: MovementPattern): boolean {
  return p === "SQUAT" || p === "HINGE" || p === "LUNGE";
}
export function isCompoundPattern(p: MovementPattern): boolean {
  return p !== "ISOLATION" && p !== "OTHER" && p !== "CORE";
}

// ---------------------------------------------------------------------------
// Force type
// ---------------------------------------------------------------------------

export type DerivedForce = "PUSH" | "PULL" | "STATIC";

export function deriveForceType(ex: TaxonomyInput): DerivedForce {
  const p = derivePattern(ex);
  if (isPushPattern(p)) return "PUSH";
  if (isPullPattern(p)) return "PULL";
  if (p === "CORE" || p === "CARRY") return "STATIC";
  return "STATIC";
}

// --------------------------------------------------------------------------
// Explicit movement-feature predicates
// --------------------------------------------------------------------------

/**
 * Explicit feature overrides keyed by `slug` (or a well-known sub-name), applied
 * BEFORE heuristic regex so ambiguous movements are classified deterministically.
 * This keeps the regex banks small and avoids false positives on short tokens.
 */
const OVERRIDE_MAP: Record<string, Partial<{ pattern: MovementPattern; unilateral: boolean; isometric: boolean; plyometric: boolean }>> = {
  "pull-up": { pattern: "PULL_V", unilateral: false },
  "chin-up": { pattern: "PULL_V", unilateral: false },
  "muscle-up": { pattern: "PULL_V", unilateral: false },
  "inverted-row": { pattern: "PULL_H", unilateral: false },
  "nordic-curl": { pattern: "HINGE", unilateral: false },
  "pistol-squat": { pattern: "SQUAT", unilateral: true },
  "bulgarian-split-squat": { pattern: "LUNGE", unilateral: true },
  "plank": { pattern: "CORE", isometric: true },
  "wall-sit": { pattern: "SQUAT", isometric: true },
  "dead-hang": { pattern: "PULL_V", isometric: true },
  "hollow-body-hold": { pattern: "CORE", isometric: true },
  "l-sit": { pattern: "CORE", isometric: true, unilateral: false },
};

function overrideFor(ex: TaxonomyInput) {
  const key = (ex.slug ?? "").trim().toLowerCase();
  return key ? OVERRIDE_MAP[key] : undefined;
}

/** True when the movement is performed one side at a time. */
export function isUnilateral(ex: TaxonomyInput): boolean {
  const o = overrideFor(ex);
  if (o?.unilateral != null) return o.unilateral;
  if (typeof ex.isUnilateral === "boolean") return ex.isUnilateral;
  return UNILATERAL_RE.test(ex.name);
}

/** True for explosive jump/hop/bound movements. */
export function isPlyometric(ex: TaxonomyInput): boolean {
  const o = overrideFor(ex);
  if (o?.plyometric != null) return o.plyometric;
  return ex.category === "PLYOMETRIC" || PLYOMETRIC_RE.test(ex.name);
}

/** True for time-under-tension / static-hold movements (planks, wall sits, hangs). */
export function isIsometric(ex: TaxonomyInput): boolean {
  const o = overrideFor(ex);
  if (o?.isometric != null) return o.isometric;
  return ISOMETRIC_RE.test(ex.name) || ex.category === "MOBILITY";
}

/**
 * True for pure Olympic weightlifting / maximal-skill lifts (snatch, clean, jerk,
 * overhead squat, …). Used to keep them out of general fitness plans unless the
 * athlete is explicitly training skill or performance.
 */
export function isOlympicLift(ex: TaxonomyInput): boolean {
  if (OLYMPIC_RE.test(ex.name)) return true;
  const slug = (ex.slug ?? "").replace(/-/g, " ");
  return slug.length > 0 && OLYMPIC_RE.test(slug);
}

/** True for off-target / unorthodox movements that should be deprioritised. */
export function isUnorthodox(ex: TaxonomyInput): boolean {
  const name = `${ex.name} ${ex.nameFa ?? ""}`;
  return UNORTHODOX_RE.test(name);
}

/**
 * True when the movement places high shear/compressive load on a sensitive joint
 * (shoulder, low back, knee, wrist). Used for injury-aware exclusion and for
 * preferring stable alternatives.
 */
export function isHighJointRisk(ex: TaxonomyInput): boolean {
  if (ex.category === "PLYOMETRIC") return true;
  const joints = deriveJointStress(ex);
  const sensitive = joints.has("shoulder") || joints.has("lowerBack") || joints.has("knee") || joints.has("wrist");
  if (!sensitive) return false;
  return HIGH_SHEAR_RE.test(ex.name) || deriveDifficulty(ex) === "ADVANCED";
}

/**
 * A coarse "stability / low-shear" score, higher is gentler. Machines/bilateral
 * and non-plyometric movements score high; free-weight, unilateral, high-shear
 * movements score low. Used to prefer brace-friendly alternatives near an injury.
 */
export function stabilityScore(ex: TaxonomyInput): number {
  const eq = ex.equipment;
  let s = 0;
  if (eq.some((e) => e === "MACHINE" || e === "SMITH_MACHINE" || e === "CABLE")) s += 3;
  else if (eq.includes("RESISTANCE_BAND")) s += 2;
  else if (eq.includes("DUMBBELL") || eq.includes("BARBELL") || eq.includes("KETTLEBELL")) s += 1;
  if (ex.isBodyweight || ex.isCalisthenics) s += 1;
  if (!isUnilateral(ex)) s += 1;
  if (!isPlyometric(ex)) s += 1;
  if (isCompoundPattern(derivePattern(ex))) s -= 1;
  return s;
}

// --------------------------------------------------------------------------
// Difficulty
// ---------------------------------------------------------------------------

export function deriveDifficulty(ex: TaxonomyInput): DerivedDifficulty {
  const name = ex.name;
  const eq = ex.equipment;
  const hasHeavyFreeWeight = eq.some((e) => e === "BARBELL" || e === "DUMBBELL" || e === "KETTLEBELL");
  const hasStableKit = eq.some((e) => e === "MACHINE" || e === "SMITH_MACHINE" || e === "CABLE" || e === "RESISTANCE_BAND");

  // Explicit advanced movements win regardless of kit (e.g. ring muscle-up).
  if (ADVANCED_RE.test(name)) return "ADVANCED";

  // Unilateral / plyometric / high-shear patterns raise the bar even when the
  // equipment looks beginner-friendly (single-leg jumps on a step, etc.).
  if (ex.category === "PLYOMETRIC" || isPlyometric(ex)) {
    return isUnilateral(ex) ? "ADVANCED" : "INTERMEDIATE";
  }

  const beginnerish =
    BEGINNER_RE.test(name) ||
    (hasStableKit && !hasHeavyFreeWeight && !isUnilateral(ex));

  if (beginnerish) return "BEGINNER";

  if ((ex.isBodyweight || ex.isCalisthenics) && BASIC_BW_RE.test(name) && !isUnilateral(ex)) return "BEGINNER";

  // Heavy free-weight compounds (or unilateral variants) earn an intermediate tag.
  if (hasHeavyFreeWeight) return "INTERMEDIATE";
  if (isUnilateral(ex)) return "INTERMEDIATE";
  return "INTERMEDIATE";
}

/** Max allowed difficulty for a user's experience level. */
export function maxDifficultyFor(experience: string | null, movementRestriction: boolean): number {
  if (movementRestriction) return DIFFICULTY_ORDER.BEGINNER;
  switch (experience) {
    case "BEGINNER":
      return DIFFICULTY_ORDER.INTERMEDIATE;
    case "INTERMEDIATE":
      return DIFFICULTY_ORDER.ADVANCED;
    case "ADVANCED":
      return DIFFICULTY_ORDER.ADVANCED;
    default:
      return DIFFICULTY_ORDER.INTERMEDIATE;
  }
}

export function difficultyLevel(d: DerivedDifficulty): number {
  return DIFFICULTY_ORDER[d] ?? 1;
}

// ---------------------------------------------------------------------------
// Joint stress
// ---------------------------------------------------------------------------

export function deriveJointStress(ex: TaxonomyInput): Set<Joint> {
  const pattern = derivePattern(ex);
  const joints = new Set<Joint>();
  const eq = ex.equipment;
  const heavy = ex.isCompound && eq.some((e) => e === "BARBELL" || e === "DUMBBELL" || e === "KETTLEBELL");

  switch (pattern) {
    case "PUSH_H":
      joints.add("shoulder");
      joints.add("elbow");
      break;
    case "PUSH_V":
      joints.add("shoulder");
      joints.add("elbow");
      if (heavy) joints.add("lowerBack");
      break;
    case "PULL_H":
      joints.add("elbow");
      joints.add("shoulder");
      joints.add("lowerBack");
      break;
    case "PULL_V":
      joints.add("elbow");
      joints.add("shoulder");
      break;
    case "SQUAT":
      joints.add("knee");
      joints.add("hip");
      if (heavy) joints.add("lowerBack");
      break;
    case "HINGE":
      joints.add("hip");
      joints.add("lowerBack");
      joints.add("knee");
      break;
    case "LUNGE":
      joints.add("knee");
      joints.add("hip");
      break;
    case "CARRY":
      joints.add("lowerBack");
      joints.add("shoulder");
      break;
    case "CORE":
      joints.add("lowerBack");
      joints.add("hip");
      break;
    default:
      break;
  }

  for (const m of [...ex.primaryMuscles, ...ex.secondaryMuscles]) {
    if (m === "TRICEPS" || m === "BICEPS") joints.add("elbow");
    if (m === "FOREARMS") {
      joints.add("wrist");
      joints.add("elbow");
    }
    if (m === "CALVES") {
      joints.add("ankle");
      joints.add("knee");
    }
    if (m === "QUADRICEPS") joints.add("knee");
    if (m === "HAMSTRINGS") joints.add("knee");
    if (m === "GLUTES") joints.add("hip");
    if (SHOULDER_MUSCLES.has(m) || m === "CHEST") joints.add("shoulder");
    if (m === "TRAPS") joints.add("neck");
    if (m === "LOWER_BACK") joints.add("lowerBack");
  }
  return joints;
}

// ---------------------------------------------------------------------------
// Injury conflicts
// ---------------------------------------------------------------------------

/** Pain area → muscles to protect (hard exclusion of the target muscle). */
export const PAIN_MUSCLES: Partial<Record<PainArea, MuscleGroup[]>> = {
  SHOULDER: ["SHOULDERS", "FRONT_DELTS", "SIDE_DELTS", "REAR_DELTS"],
  ELBOW: ["TRICEPS", "BICEPS", "FOREARMS"],
  WRIST: ["FOREARMS"],
  LOWER_BACK: ["LOWER_BACK"],
  UPPER_BACK: ["UPPER_BACK", "TRAPS"],
  NECK: ["TRAPS"],
  HIP: ["HIP_FLEXORS", "GLUTES", "ADDUCTORS"],
  KNEE: ["QUADRICEPS"],
  ANKLE: ["CALVES"],
  FOOT: ["CALVES"],
  CHEST: ["CHEST", "UPPER_CHEST", "LOWER_CHEST"],
  OTHER: [],
};

/** Pain area → the joint it loads (used for high-risk movement exclusion). */
export const PAIN_JOINTS: Partial<Record<PainArea, Joint>> = {
  SHOULDER: "shoulder",
  ELBOW: "elbow",
  WRIST: "wrist",
  LOWER_BACK: "lowerBack",
  UPPER_BACK: "upperBack",
  NECK: "neck",
  HIP: "hip",
  KNEE: "knee",
  ANKLE: "ankle",
  FOOT: "ankle",
  CHEST: "shoulder",
};

export type InjuryVerdict = { level: "blocked" | "caution" | "none"; reasons: string[]; stability: number };

/** Persian label for a protected joint, used in the athlete-facing reasons. */
const JOINT_FA: Partial<Record<Joint, string>> = {
  shoulder: "شانه",
  elbow: "آرنج",
  wrist: "مچ دست",
  neck: "گردن",
  upperBack: "بالای پشت",
  lowerBack: "کمر",
  hip: "لگن",
  knee: "زانو",
  ankle: "مچ پا",
};

/** Persian label for the injured region. */
const AREA_FA: Partial<Record<PainArea, string>> = {
  NECK: "گردن",
  SHOULDER: "شانه",
  CHEST: "سینه",
  ELBOW: "آرنج",
  WRIST: "مچ دست",
  UPPER_BACK: "بالای پشت",
  LOWER_BACK: "کمر",
  HIP: "لگن",
  KNEE: "زانو",
  ANKLE: "مچ پا",
  FOOT: "پا",
  OTHER: "ناحیه دیگر",
};

/**
 * Decide how a reported injury affects an exercise.
 *
 * The check considers BOTH primary and secondary muscles, the loaded joints and
 * the movement pattern — not just the prime mover. It hard-blocks exercises that
 * directly train the injured muscle and high-shear movements on the injured
 * joint, while softer loading is only a caution (so we never strip a whole body
 * region out). Reasons are Persian and athlete-facing.
 *
 * `stability` (higher = gentler) lets the planner prefer brace-friendly
 * alternatives near an injury. This is a heuristic safety aid, NOT medical advice.
 */
export function injuryVerdict(ex: TaxonomyInput, areas: PainArea[]): InjuryVerdict {
  const stability = stabilityScore(ex);
  if (areas.length === 0) return { level: "none", reasons: [], stability };
  const pattern = derivePattern(ex);
  const joints = deriveJointStress(ex);
  const highRisk = isHighJointRisk(ex);
  const riskyMovement =
    highRisk ||
    deriveDifficulty(ex) === "ADVANCED" ||
    ((pattern === "SQUAT" || pattern === "LUNGE" || pattern === "HINGE") && /one|single|pistol|jump/i.test(ex.name));

  const reasons: string[] = [];
  let level: InjuryVerdict["level"] = "none";
  const bump = (l: InjuryVerdict["level"]) => {
    if (l === "blocked") level = "blocked";
    else if (l === "caution" && level !== "blocked") level = "caution";
  };

  for (const area of areas) {
    const muscles = PAIN_MUSCLES[area] ?? [];
    const joint = PAIN_JOINTS[area];
    const areaFa = AREA_FA[area] ?? "ناحیه آسیب‌دیده";
    const jointFa = joint ? JOINT_FA[joint] ?? joint : "";

    // Direct training of the injured muscle (prime mover) is a hard block.
    const primeHit = ex.primaryMuscles.find((m) => muscles.includes(m));
    if (primeHit) {
      return {
        level: "blocked",
        reasons: [`حرکت ${muscleFa(primeHit)} را که ناحیه آسیب‌دیده «${areaFa}» است هدف می‌گیرد.`],
        stability,
      };
    }

    // High-shear load on the injured joint is blocked; moderate load warns.
    if (joint && joints.has(joint)) {
      if (riskyMovement) {
        return {
          level: "blocked",
          reasons: [`حرکتِ پرریسک، مفصل ${jointFa} (${areaFa}) را تحت فشار زیاد قرار می‌دهد.`],
          stability,
        };
      }
      reasons.push(`فشار روی مفصل ${jointFa} (${areaFa}).`);
      bump("caution");
    }

    // Secondary involvement: gentler mention, but still a caution.
    const secHit = ex.secondaryMuscles.filter((m) => muscles.includes(m));
    if (secHit.length) {
      reasons.push(`درگیری عضله کمکی ${musclesFa(secHit)} (${areaFa}).`);
      bump("caution");
    }
  }
  return { level, reasons, stability };
}

// ---------------------------------------------------------------------------
// Equipment contract
// ---------------------------------------------------------------------------

/**
 * The dataset stores `equipment` as the REQUIRED kit (AND semantics; always a
 * single entry after import). A movement is executable only when the user owns
 * every required item. BODYWEIGHT is always available.
 */
export function equipmentSatisfied(ex: TaxonomyInput, have: Set<EquipmentType>): boolean {
  const reqs = ex.equipment;
  if (reqs.length === 0) return ex.isBodyweight || ex.isCalisthenics;
  return reqs.every((r) => r === "BODYWEIGHT" || have.has(r));
}
