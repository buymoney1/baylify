import type { EquipmentType, MuscleGroup } from "@prisma/client";

/**
 * Deterministic Persian content generator for the exercise library.
 *
 * The source dataset (hasaneyldrm/exercises-dataset) ships English names and
 * instructions in many languages — but no Persian. This module composes a
 * readable Persian name and a Persian execution guide from the structured
 * attributes we do have (English name tokens, primary muscles, equipment).
 *
 * The results are written into the database by `scripts/backfill-fa.ts` so the
 * UI can show Persian everywhere without any English fallback.
 */

const MUSCLE_FA: Partial<Record<MuscleGroup, string>> = {
  CHEST: "سینه",
  UPPER_CHEST: "بالای سینه",
  LOWER_CHEST: "پایین سینه",
  BACK: "پشت",
  LATS: "زیربغل",
  UPPER_BACK: "بالای پشت",
  LOWER_BACK: "کمر",
  TRAPS: "کول",
  SHOULDERS: "سرشانه",
  FRONT_DELTS: "دلتوئید جلو",
  SIDE_DELTS: "دلتوئید میانی",
  REAR_DELTS: "دلتوئید پشت",
  BICEPS: "جلو بازو",
  TRICEPS: "پشت بازو",
  FOREARMS: "ساعد",
  QUADRICEPS: "چهارسر ران",
  HAMSTRINGS: "همسترینگ",
  GLUTES: "باسن",
  CALVES: "ساق پا",
  ABS: "شکم",
  OBLIQUES: "پهلو",
  HIP_FLEXORS: "خم‌کننده ران",
  ADDUCTORS: "نزدیک‌کننده ران",
  ABDUCTORS: "دورکننده ران",
  SERRATUS: "دندانه‌ای",
  FULL_BODY: "تمام بدن",
};

const EQUIP_FA: Partial<Record<EquipmentType, string>> = {
  DUMBBELL: "دمبل",
  BARBELL: "هالتر",
  CABLE: "سیم‌کش",
  MACHINE: "دستگاه",
  SMITH_MACHINE: "اسمیت",
  KETTLEBELL: "کتل‌بل",
  RESISTANCE_BAND: "کش",
  PULL_UP_BAR: "بارفیکس",
  PARALLEL_BARS: "پارالل",
  RINGS: "رینگ",
  BENCH_FLAT: "نیمکت",
  BENCH_ADJUSTABLE: "نیمکت",
  BOX: "جعبه",
  STEP: "پله",
  MAT: "زیرانداز",
  WEIGHTED_BELT: "کمربند وزنه",
  DIP_BELT: "کمربند دیپ",
};

type MovementKind =
  | "press"
  | "curl"
  | "row"
  | "pulldown"
  | "raise"
  | "squat"
  | "lunge"
  | "deadlift"
  | "fly"
  | "extension"
  | "crunch"
  | "plank"
  | "pushup"
  | "pullup"
  | "dip"
  | "shrug"
  | "kickback"
  | "pullover"
  | "swing"
  | "generic";

type Movement = { kind: MovementKind; fa: string };

function movementFor(name: string, muscles: MuscleGroup[]): Movement | null {
  const has = (m: MuscleGroup) => muscles.includes(m);
  const n = name.toLowerCase();

  // Multi-word / specific patterns first.
  const table: { re: RegExp; kind: MovementKind; fa: () => string }[] = [
    { re: /push[- ]?up/, kind: "pushup", fa: () => "شنا" },
    { re: /pull[- ]?up|\bchin[- ]?up/, kind: "pullup", fa: () => "بارفیکس" },
    { re: /pulldown|pull[- ]?down/, kind: "pulldown", fa: () => "" },
    { re: /pushdown|push[- ]?down/, kind: "kickback", fa: () => "پوش‌داون" },
    { re: /pullover|pull[- ]?over/, kind: "pullover", fa: () => "پولاور" },
    { re: /deadlift/, kind: "deadlift", fa: () => "ددلیفت" },
    { re: /good morning/, kind: "deadlift", fa: () => "گود مورنینگ" },
    { re: /hip thrust/, kind: "generic", fa: () => "هیپ تراست" },
    { re: /kickback/, kind: "kickback", fa: () => "کیک‌بک" },
    { re: /skull ?crusher|skull ?crushers/, kind: "extension", fa: () => "پشت بازو" },
    { re: /\brow\b|\brows\b|rowing/, kind: "row", fa: () => "قایقی" },
    { re: /\bdip\b|\bdips\b/, kind: "dip", fa: () => "دیپ" },
    { re: /\bshrug\b|\bshrugs\b/, kind: "shrug", fa: () => "شراگ" },
    { re: /hyperextension/, kind: "extension", fa: () => "هایپراکستنشن" },
    { re: /kickback/, kind: "kickback", fa: () => "کیک‌بک" },
    { re: /swing/, kind: "swing", fa: () => "سوئینگ" },
    { re: /\bclean\b/, kind: "generic", fa: () => "کلین" },
    { re: /\bsnatch\b/, kind: "generic", fa: () => "اسنچ" },
    { re: /\bjerk\b/, kind: "generic", fa: () => "جرک" },
    { re: /\bcalf\b/, kind: "raise", fa: () => "ساق پا" },
    { re: /\bpress\b|\bpresses\b/, kind: "press", fa: () => "پرس" },
    { re: /\bcurl\b|\bcurls\b/, kind: "curl", fa: () => (has("HAMSTRINGS") ? "پشت پا" : has("FOREARMS") ? "مچ" : "جلو بازو") },
    { re: /\bextension\b|\bextensions\b/, kind: "extension", fa: () => (has("QUADRICEPS") || has("TRICEPS") ? "" : "اکستنشن") },
    { re: /\braise\b|\braises\b|\braised\b/, kind: "raise", fa: () => (has("CALVES") ? "ساق پا" : has("SHOULDERS") || has("SIDE_DELTS") || has("FRONT_DELTS") || has("REAR_DELTS") ? "نشر" : "بالا بردن") },
    { re: /\bfly\b|\bflyes\b/, kind: "fly", fa: () => "پروانه" },
    { re: /\bsquat\b|\bsquats\b/, kind: "squat", fa: () => "اسکوات" },
    { re: /\blunge\b|\blunges\b/, kind: "lunge", fa: () => "لانج" },
    { re: /\bcrunch\b|\bcrunchs\b|\bcrunchs?\b/, kind: "crunch", fa: () => "کرانچ" },
    { re: /sit[- ]?up|sit[- ]?ups/, kind: "crunch", fa: () => "دراز‌نشست" },
    { re: /\bplank\b/, kind: "plank", fa: () => "پلانک" },
    { re: /\bbridge\b/, kind: "generic", fa: () => "پل" },
    { re: /\btwist\b|\btwisting\b|\brotation\b/, kind: "generic", fa: () => "چرخش" },
    { re: /\bpull\b/, kind: "row", fa: () => "کشیدن" },
  ];

  for (const row of table) {
    if (row.re.test(n)) return { kind: row.kind, fa: row.fa() };
  }
  return null;
}

const MODIFIERS: { re: RegExp; fa: string }[] = [
  { re: /\bincline\b/, fa: "شیب مثبت" },
  { re: /\bdecline\b/, fa: "شیب منفی" },
  { re: /\boverhead\b/, fa: "بالای سر" },
  { re: /\bbehind[- ]neck|behind the neck/, fa: "از پشت گردن" },
  { re: /\bseated\b|\bsitted\b/, fa: "نشسته" },
  { re: /\bstanding\b/, fa: "ایستاده" },
  { re: /\blying\b|\bsupine\b/, fa: "خوابیده" },
  { re: /\bkneeling\b/, fa: "زانو زده" },
  { re: /\bhanging\b/, fa: "آویزان" },
  { re: /\bsumo\b/, fa: "سومو" },
  { re: /\bpreacher\b/, fa: "لاری" },
  { re: /\bconcentration\b/, fa: "متمرکز" },
  { re: /\bhammer\b/, fa: "چکشی" },
  { re: /\breverse\b|\brevers\b|\breversed\b/, fa: "معکوس" },
  { re: /\bside\b/, fa: "از پهلو" },
  { re: /\bfront\b/, fa: "از جلو" },
  { re: /\brear\b|\bback\b(?! extension)/, fa: "از پشت" },
  { re: /\bclose[- ]grip\b/, fa: "گریپ بسته" },
  { re: /\bwide[- ]grip\b/, fa: "گریپ باز" },
  { re: /\bone[- ]arm\b|\bsingle[- ]arm\b/, fa: "تک‌دست" },
  { re: /\balternat(e|ing)\b/, fa: "متناوب" },
  { re: /\bbent\b/, fa: "خم" },
  { re: /\barcher\b/, fa: "آرچر" },
  { re: /\bpistol\b/, fa: "پیستول" },
  { re: /\bgoblet\b/, fa: "گابلت" },
  { re: /\bfrench\b/, fa: "فرانسوی" },
];

function displayEquipment(equipment: EquipmentType[]): string {
  const priority: EquipmentType[] = [
    "BARBELL",
    "DUMBBELL",
    "CABLE",
    "MACHINE",
    "SMITH_MACHINE",
    "KETTLEBELL",
    "RESISTANCE_BAND",
    "PULL_UP_BAR",
    "PARALLEL_BARS",
    "RINGS",
    "BENCH_ADJUSTABLE",
    "BENCH_FLAT",
    "BOX",
    "STEP",
    "WEIGHTED_BELT",
    "DIP_BELT",
    "MAT",
  ];
  for (const eq of priority) {
    if (equipment.includes(eq) && EQUIP_FA[eq]) return EQUIP_FA[eq] as string;
  }
  return "";
}

/** Compose a readable Persian name from the exercise's structured attributes. */
export function buildPersianName(
  name: string,
  primaryMuscles: MuscleGroup[],
  equipment: EquipmentType[],
): string {
  const tokens: string[] = [];
  const push = (t: string) => {
    if (t && !tokens.includes(t)) tokens.push(t);
  };

  const muscle = primaryMuscles[0] ? MUSCLE_FA[primaryMuscles[0]] : "";
  const movement = movementFor(name, primaryMuscles);
  const equip = displayEquipment(equipment);

  // Muscle/region first, then the movement (skip if it repeats the muscle),
  // then equipment, then orientation/modifiers.
  if (muscle) push(muscle);
  if (movement && movement.fa !== muscle) push(movement.fa);
  if (equip) push(equip);

  let modCount = 0;
  for (const m of MODIFIERS) {
    if (modCount >= 2) break;
    if (m.re.test(name.toLowerCase()) && !tokens.includes(m.fa)) {
      push(m.fa);
      modCount += 1;
    }
  }

  // Deduplicate at the word level so phrases like «زیربغل زیربغل سیم‌کش» collapse.
  const words: string[] = [];
  for (const token of tokens) {
    for (const word of token.split(/\s+/).filter(Boolean)) {
      if (!words.includes(word)) words.push(word);
    }
  }

  return words.join(" ").trim() || name;
}

type Guide = { description: string; steps: string[] };

/** Compose a Persian execution guide keyed on the movement pattern. */
export function buildPersianGuide(
  name: string,
  primaryMuscles: MuscleGroup[],
  equipment: EquipmentType[],
): Guide {
  const muscle = primaryMuscles[0] ? MUSCLE_FA[primaryMuscles[0]] : "عضله هدف";
  const movement = movementFor(name, primaryMuscles);
  const equip = displayEquipment(equipment);
  const equipPhrase = equip ? ` ${equip}` : "";

  const templates: Record<MovementKind, string[]> = {
    press: [
      `تجهیزات${equipPhrase} را در وضعیت پایدار بگیرید و بدن را آماده نگه دارید.`,
      `همراه با بازدم، وزنه را با کنترل به سمت جلو/بالا فشار دهید تا ${muscle} منقبض شود.`,
      "در انتهای دامنه حرکت یک لحظه توقف کنید و انقباض را حفظ کنید.",
      "همراه با دم، به‌آرامی و با کنترل به وضعیت اولیه برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    curl: [
      `وزنه${equipPhrase} را در دست بگیرید و در وضعیت مناسب قرار بگیرید.`,
      `آرنج‌ها را تقریباً ثابت نگه دارید و وزنه را جمع کنید تا ${muscle} منقبض شود.`,
      "در بالا عضله را فشرده نگه دارید.",
      "به‌آرامی و بدون تاب دادن بدن، وزنه را پایین بیاورید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    row: [
      `تجهیزات${equipPhrase} را بگیرید و ستون فقرات را صاف نگه دارید.`,
      `وزنه را به سمت بدن بکشید و تیغه‌های شانه را به هم نزدیک کنید تا ${muscle} منقبض شود.`,
      "در انتهای حرکت، انقباض را یک لحظه حفظ کنید.",
      "به‌آرامی و با کنترل وزنه را رها کنید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    pulldown: [
      `دستگیره را با گریپ مناسب بگیرید و بدن را ثابت نگه دارید.`,
      `میله را به سمت سینه پایین بکشید تا ${muscle} منقبض شود.`,
      "شانه‌ها را پایین نگه دارید و از تاب دادن بدن پرهیز کنید.",
      "به‌آرامی میله را تا کشش کامل بالا ببرید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    raise: [
      `وزنه${equipPhrase} را بگیرید و در وضعیت پایدار قرار بگیرید.`,
      `وزنه را با کنترل بالا ببرید تا ${muscle} منقبض شود.`,
      "از تاب دادن بدن و استفاده از مومنتوم خودداری کنید.",
      "به‌آرامی به وضعیت اولیه برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    squat: [
      "پاها را به اندازه عرض شانه باز کنید و بدن را صاف نگه دارید.",
      "همراه با دم، زانوها را خم کنید و تا حد کنترل‌شده پایین بروید.",
      "سینه را باز و کمر را صاف نگه دارید.",
      "همراه با بازدم، از پاشنه پاها به بالا فشار دهید و برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    lunge: [
      "در وضعیت ایستاده قرار بگیرید و بدن را صاف نگه دارید.",
      "یک قدم به جلو بردارید و زانوها را خم کنید.",
      "زانوی عقب را کنترل‌شده پایین ببرید.",
      "به وضعیت اولیه برگردید و یا با پای دیگر تکرار کنید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    deadlift: [
      `تجهیزات${equipPhrase} را بگیرید و کمر را صاف نگه دارید.`,
      "همراه با بازدم، با فشار پاها وزنه را بالا بیاورید.",
      "بدن را در طول حرکت صاف نگه دارید و از گرد کردن کمر پرهیز کنید.",
      "به‌آرامی و با کنترل وزنه را پایین ببرید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    fly: [
      `وزنه${equipPhrase} را بگیرید و در وضعیت مناسب قرار بگیرید.`,
      `دست‌ها را کمی خم کنید و به سمت هم بیاورید تا ${muscle} منقبض شود.`,
      "در انتهای حرکت انقباض را حفظ کنید.",
      "به‌آرامی دست‌ها را باز کنید و کشش را حس کنید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    extension: [
      `تجهیزات${equipPhrase} را بگیرید و در وضعیت پایدار قرار بگیرید.`,
      `با کنترل حرکت را اجرا کنید تا ${muscle} منقبض شود.`,
      "از حرکت ناگهانی و بی‌کنترل پرهیز کنید.",
      "به‌آرامی به وضعیت اولیه برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    crunch: [
      "به پشت دراز بکشید و زانوها را خم کنید.",
      "شکم را منقبض کنید و بالاتنه را کمی بالا بیاورید.",
      "از کشیدن گردن با دست پرهیز کنید.",
      "به‌آرامی پایین بیایید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    plank: [
      "بدن را در یک خط صاف از سر تا پا نگه دارید.",
      "شکم و باسن را منقبض کنید و کمر را صاف نگه دارید.",
      "به‌آرامی نفس بکشید و تعادل را حفظ کنید.",
      "بدون افتادن کمر، زمان تعیین‌شده را نگه دارید.",
    ],
    pushup: [
      "دست‌ها را به اندازه عرض شانه روی زمین قرار دهید.",
      "بدن را صاف نگه دارید و همراه با دم پایین بروید.",
      "همراه با بازدم فشار دهید و بالا بیایید.",
      "شکم و باسن را منقبض نگه دارید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    pullup: [
      "میله را با گریپ مناسب بگیرید و از حالت آویزان شروع کنید.",
      `بدن را به سمت بالا بکشید تا ${muscle} منقبض شود.`,
      "از تاب دادن بدن پرهیز کنید.",
      "به‌آرامی تا کشش کامل پایین بیایید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    dip: [
      "دست‌ها را روی پارالل یا نیمکت قرار دهید و بدن را صاف نگه دارید.",
      "آرنج‌ها را خم کنید و تا حد کنترل‌شده پایین بروید.",
      "همراه با بازدم فشار دهید و بالا بیایید.",
      "شانه‌ها را پایین نگه دارید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    shrug: [
      "وزنه را در دست بگیرید و بدن را صاف نگه دارید.",
      "شانه‌ها را به سمت بالا بکشید و کول را منقبض کنید.",
      "یک لحظه انقباض را حفظ کنید.",
      "به‌آرامی شانه‌ها را پایین ببرید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    kickback: [
      `وزنه${equipPhrase} را بگیرید و در وضعیت مناسب قرار بگیرید.`,
      `بازو/پا را صاف کنید تا ${muscle} در انتهای حرکت منقبض شود.`,
      "بدن را ثابت نگه دارید و از تاب دادن پرهیز کنید.",
      "به‌آرامی به وضعیت اولیه برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    pullover: [
      `وزنه${equipPhrase} را بگیرید و در وضعیت مناسب دراز بکشید.`,
      `وزنه را از بالای سر به سمت پایین و عقب ببرید تا ${muscle} کشیده شود.`,
      "آرنج‌ها را کمی خم نگه دارید.",
      "به‌آرامی به وضعیت اولیه برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    swing: [
      "وزنه را با دو دست بگیرید و بدن را آماده نگه دارید.",
      "با حرکت لولای باسن، وزنه را به سمت جلو و بالا سوئینگ کنید.",
      "حرکت از باسن و ران‌ها بیاید، نه از کمر.",
      "وزنه را کنترل‌شده به عقب برگردانید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
    generic: [
      `تجهیزات${equipPhrase} را آماده کنید و در وضعیت مناسب قرار بگیرید.`,
      `حرکت را با کنترل اجرا کنید تا ${muscle} منقبض شود.`,
      "فرم صحیح بدن را در طول حرکت حفظ کنید.",
      "به‌آرامی به وضعیت اولیه برگردید.",
      "حرکت را برای تعداد تکرار هدف تکرار کنید.",
    ],
  };

  const steps = templates[movement?.kind ?? "generic"];
  const description = `راهنمای اجرای حرکت برای ${muscle}${equip ? ` با ${equip}` : ""}. فرم صحیح و کنترل حرکت را در طول اجرا حفظ کنید.`;
  return { description, steps };
}
