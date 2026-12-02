import { PrismaClient, type Prisma } from "@prisma/client";
import { buildPersianGuide, buildPersianName } from "../lib/exercise-fa";

const p = new PrismaClient();

async function main() {
  // Resume-friendly: only translate rows that don't have a Persian name yet.
  const all = await p.exercise.findMany({
    where: { nameFa: null },
    select: {
      id: true,
      name: true,
      primaryMuscles: true,
      equipment: true,
      instructions: true,
      instructionSteps: true,
      searchText: true,
    },
  });

  console.log("to process:", all.length);

  let updated = 0;
  let failed = 0;

  const BATCH = 25;
  for (let i = 0; i < all.length; i += BATCH) {
    const slice = all.slice(i, i + BATCH);
    await Promise.all(
      slice.map(async (ex) => {
        try {
          const nameFa = buildPersianName(ex.name, ex.primaryMuscles, ex.equipment);
          const guide = buildPersianGuide(ex.name, ex.primaryMuscles, ex.equipment);

          const instructions = { ...((ex.instructions ?? {}) as Record<string, unknown>), fa: guide.description };
          const instructionSteps = { ...((ex.instructionSteps ?? {}) as Record<string, unknown>), fa: guide.steps };

          const baseSearch = (ex.searchText ?? ex.name).replace(/\s+/g, " ").trim();
          const searchText = baseSearch.includes(nameFa) ? baseSearch : `${baseSearch} ${nameFa}`;

          await p.exercise.update({
            where: { id: ex.id },
            data: {
              nameFa,
              instructions: instructions as Prisma.InputJsonValue,
              instructionSteps: instructionSteps as Prisma.InputJsonValue,
              searchText,
            },
          });
          updated += 1;
        } catch (error) {
          failed += 1;
          console.error("failed for", ex.name, error);
        }
      }),
    );
    console.log(`progress ${Math.min(i + BATCH, all.length)}/${all.length}`);
  }

  console.log(`updated=${updated} failed=${failed}`);
  await p.$disconnect();
}

main();
