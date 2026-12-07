import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const tpl = await prisma.smsTemplate.update({
    where: { eventKey: "auth.otp" },
    data: { variables: ["CODE"], patternCode: "197174" },
    select: { eventKey: true, variables: true, patternCode: true, isActive: true },
  });
  console.log("auth.otp ->", JSON.stringify(tpl));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
