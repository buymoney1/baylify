import { redirect } from "next/navigation";
import { getSessionUserId } from "./auth";
import { prisma } from "./prisma";
import { promoteMaturedCommissions } from "./affiliate";

export type PartnerContext = {
  userId: string;
  partner: {
    id: string;
    code: string;
    status: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    email: string | null;
    city: string | null;
    iban: string | null;
    accountHolder: string | null;
    bankName: string | null;
    groupName: string | null;
    commissionBps: number | null;
    activatedAt: Date | null;
  };
};

/** Resolve the signed-in partner, or redirect. Used by /partner pages. */
export async function requirePartner(): Promise<PartnerContext> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const partner = await prisma.partnerProfile.findUnique({ where: { userId } });
  if (!partner) redirect("/partners");

  await promoteMaturedCommissions(partner.id);

  return {
    userId,
    partner: {
      id: partner.id,
      code: partner.code,
      status: partner.status,
      firstName: partner.firstName,
      lastName: partner.lastName,
      phone: partner.phone,
      email: partner.email,
      city: partner.city,
      iban: partner.iban,
      accountHolder: partner.accountHolder,
      bankName: partner.bankName,
      groupName: partner.groupName,
      commissionBps: partner.commissionBps,
      activatedAt: partner.activatedAt,
    },
  };
}

/** The contract that should be shown/signed for a partner right now. */
export async function getActiveContract() {
  const settings = await prisma.affiliateSetting.findUnique({ where: { id: "singleton" } });
  if (settings?.defaultContractId) {
    const contract = await prisma.partnerContract.findUnique({
      where: { id: settings.defaultContractId },
    });
    if (contract && contract.status === "PUBLISHED") return contract;
  }
  return prisma.partnerContract.findFirst({
    where: { status: "PUBLISHED", isDefault: true },
    orderBy: { effectiveFrom: "desc" },
  });
}
