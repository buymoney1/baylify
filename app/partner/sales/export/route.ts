import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";

// CSV export of a partner's own commissions. Ownership enforced via session.
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return new NextResponse("Unauthorized", { status: 401 });

  const partner = await prisma.partnerProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!partner) return new NextResponse("Forbidden", { status: 403 });

  const commissions = await prisma.partnerCommission.findMany({
    where: { partnerId: partner.id },
    orderBy: { createdAt: "desc" },
  });
  const saleIds = commissions.map((c) => c.saleId);
  const sales = saleIds.length
    ? await prisma.affiliateSale.findMany({
        where: { id: { in: saleIds } },
        select: { id: true, grossToman: true, createdAt: true },
      })
    : [];
  const saleMap = new Map(sales.map((s) => [s.id, s]));

  const header = ["sale_id", "date", "gross_toman", "rate_percent", "commission_toman", "status"];
  const rows = commissions.map((c) => {
    const s = saleMap.get(c.saleId);
    return [
      c.saleId,
      (s?.createdAt ?? c.createdAt).toISOString(),
      s?.grossToman ?? 0,
      Math.round(c.rateBps / 100),
      c.amountToman,
      c.status,
    ].join(",");
  });
  const csv = "\uFEFF" + [header.join(","), ...rows].join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="partner-sales.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
