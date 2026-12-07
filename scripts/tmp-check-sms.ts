import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const row = await prisma.systemSetting.findUnique({ where: { key: "sms_config" } });
  console.log("sms_config:", JSON.stringify(row?.value ?? null));
  const tpls = await prisma.smsTemplate.findMany({
    select: { eventKey: true, patternCode: true, isActive: true, variables: true },
  });
  console.log("templates:", JSON.stringify(tpls, null, 2));
  const count = await prisma.user.count();
  console.log("users:", count);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
