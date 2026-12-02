/**
 * Ensure the User.email / User.phone unique indexes are PARTIAL (only index
 * documents where the field is actually a string).
 *
 * Why: Prisma's default `@unique` on optional Mongo fields creates a non-sparse
 * unique index. MongoDB then treats every `null` as the same value, so only ONE
 * user with a null email/phone can exist. Onboarding creates provisional users
 * with null phone/email, so a second signup would fail with a unique-constraint
 * error.
 *
 * Run this after any `prisma db push` / migration that might recreate the default
 * indexes:
 *   npx tsx scripts/ensure-user-indexes.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  for (const name of ["User_email_key", "User_phone_key"]) {
    try {
      await prisma.$runCommandRaw({ dropIndexes: "User", index: name });
    } catch {
      // Index may not exist yet — safe to ignore.
    }
  }

  await prisma.$runCommandRaw({
    createIndexes: "User",
    indexes: [
      {
        key: { email: 1 },
        name: "User_email_key",
        unique: true,
        partialFilterExpression: { email: { $type: "string" } },
      },
      {
        key: { phone: 1 },
        name: "User_phone_key",
        unique: true,
        partialFilterExpression: { phone: { $type: "string" } },
      },
    ],
  });

  console.log("Ensured partial unique indexes on User.email and User.phone.");
}

main()
  .catch((error) => {
    console.error("ensure-user-indexes failed", error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
