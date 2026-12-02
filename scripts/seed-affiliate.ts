import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PERMISSIONS: { code: string; title: string }[] = [
  { code: "partners.view", title: "مشاهده پارتنرها" },
  { code: "partners.applications", title: "بررسی درخواست‌های همکاری" },
  { code: "partners.contracts", title: "مدیریت قراردادها" },
  { code: "partners.commissions", title: "مدیریت کمیسیون‌ها" },
  { code: "partners.payouts", title: "مدیریت تسویه‌ها" },
  { code: "partners.settings", title: "تنظیمات همکاری در فروش" },
  { code: "partners.reports", title: "گزارش‌ها" },
];

const ROLES: { code: string; title: string; perms: string[] }[] = [
  { code: "SUPER_ADMIN", title: "مدیر ارشد", perms: PERMISSIONS.map((p) => p.code) },
  {
    code: "ADMIN",
    title: "مدیر",
    perms: [
      "partners.view",
      "partners.applications",
      "partners.contracts",
      "partners.commissions",
      "partners.payouts",
      "partners.reports",
    ],
  },
  {
    code: "PARTNER_MANAGER",
    title: "مدیر پارتنرها",
    perms: ["partners.view", "partners.applications", "partners.contracts", "partners.reports"],
  },
  {
    code: "FINANCE_MANAGER",
    title: "مدیر مالی",
    perms: ["partners.view", "partners.commissions", "partners.payouts", "partners.reports"],
  },
  {
    code: "SUPPORT_MANAGER",
    title: "مدیر پشتیبانی",
    perms: ["partners.view"],
  },
];

const PLANS = [
  { code: "monthly", title: "اشتراک یک‌ماهه", priceToman: 149000, durationDays: 30, sortOrder: 1 },
  { code: "quarterly", title: "اشتراک سه‌ماهه", priceToman: 399000, durationDays: 90, sortOrder: 2 },
  { code: "semiannual", title: "اشتراک شش‌ماهه", priceToman: 749000, durationDays: 180, sortOrder: 3 },
  { code: "annual", title: "اشتراک یک‌ساله", priceToman: 1290000, durationDays: 365, sortOrder: 4 },
];

const DEFAULT_CONTRACT_BODY = `قرارداد همکاری در فروش سامانه بایلیفای

این قرارداد بین «بایلیفای» (از این پس «شرکت») و {{partnerName}} با شماره تماس {{phone}} (از این پس «همکار») منعقد می‌گردد.

۱. موضوع قرارداد
همکار متعهد می‌شود از طریق کد معرف {{partnerCode}} و لینک اختصاصی خود، نسبت به معرفی و جذب مشتری برای خرید اشتراک‌های بایلیفای اقدام نماید.

۲. مدت قرارداد
این قرارداد از تاریخ {{startDate}} آغاز و برای مدت {{durationText}} اعتبار دارد.

۳. کمیسیون
درصد کمیسیون فروش برای همکار معادل {{commissionPercent}} از مبلغ خالص پرداخت موفق قابل انتساب تعیین می‌شود. تغییرات آتی نرخ، بر فروش‌های ثبت‌شده پیشین اثر ندارد.

۴. شرایط پرداخت
حداقل مبلغ تسویه {{minPayoutToman}} تومان است. تسویه‌ها پس از تأیید و بر اساس {{paymentTerms}} به شماره شبا {{iban}} به نام صاحب حساب واریز می‌گردد.

۵. تعهدات همکار
همکار متعهد می‌شود از روش‌های تبلیغاتی منصفانه و قانونی استفاده کند و از هرگونه تبلیغ گمراه‌کننده یا نقض قوانین خودداری نماید.

۶. فسخ
شرکت می‌تواند در صورت تخلف، سوءاستفاده یا فعالیت مشکوک، این قرارداد را فسخ و کمیسیون‌های مرتبط را برگشت دهد.

۷. پذیرش الکترونیکی
با تأیید نهایی و امضای الکترونیکی، همکار اعلام می‌کند متن این قرارداد را مطالعه کرده و می‌پذیرد. تاریخ امضا: {{signDate}}.

توجه حقوقی: این سند به‌عنوان ثبت و مستندسازی رضایت و امضای الکترونیکی است و پیش از استفاده تجاری باید توسط مشاور حقوقی بررسی شود.`;

async function main() {
  // Permissions
  const permMap = new Map<string, string>();
  for (const p of PERMISSIONS) {
    const row = await prisma.adminPermission.upsert({
      where: { code: p.code },
      create: { code: p.code, title: p.title },
      update: { title: p.title },
    });
    permMap.set(p.code, row.id);
  }

  // Roles + role-permission links
  for (const r of ROLES) {
    const role = await prisma.adminRole.upsert({
      where: { code: r.code },
      create: { code: r.code, title: r.title, isSystem: true },
      update: { title: r.title },
    });
    for (const code of r.perms) {
      const permissionId = permMap.get(code);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        create: { roleId: role.id, permissionId },
        update: {},
      });
    }
  }

  // Subscription plans
  for (const plan of PLANS) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      create: { ...plan, features: [], isActive: true },
      update: { title: plan.title, priceToman: plan.priceToman, durationDays: plan.durationDays, sortOrder: plan.sortOrder },
    });
  }

  // Affiliate settings singleton
  await prisma.affiliateSetting.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });

  // Default contract (published) if none exists
  const existingDefault = await prisma.partnerContract.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
  let defaultContractId = existingDefault?.id;
  if (!defaultContractId) {
    const count = await prisma.partnerContract.count({ where: { title: "قرارداد همکاری در فروش" } });
    const contract = await prisma.partnerContract.create({
      data: {
        title: "قرارداد همکاری در فروش",
        version: count + 1,
        body: DEFAULT_CONTRACT_BODY,
        summary:
          "کمیسیون بر اساس درصد تعیین‌شده از مبلغ خالص پرداخت موفق، با دوره انتظار قبل از قابل برداشت شدن، و تسویه پس از رسیدن به حداقل مبلغ.",
        status: "PUBLISHED",
        effectiveFrom: new Date(),
        isDefault: true,
      },
    });
    defaultContractId = contract.id;
    await prisma.affiliateSetting.update({
      where: { id: "singleton" },
      data: { defaultContractId },
    });
  }

  // Assign SUPER_ADMIN to the primary existing user (first user) for bootstrapping.
  const firstUser = await prisma.user.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true, phone: true } });
  const superRole = await prisma.adminRole.findUnique({ where: { code: "SUPER_ADMIN" } });
  if (firstUser && superRole) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: firstUser.id, roleId: superRole.id } },
      create: { userId: firstUser.id, roleId: superRole.id },
      update: {},
    });
    console.log(`Assigned SUPER_ADMIN to user ${firstUser.phone ?? firstUser.id}`);
  }

  console.log("Seed complete:", {
    permissions: PERMISSIONS.length,
    roles: ROLES.length,
    plans: PLANS.length,
    defaultContractId,
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
