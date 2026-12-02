import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS } from "@/lib/admin-auth";

function csvResponse(header: string[], rows: (string | number)[][], filename: string) {
  const body = [header.join(","), ...rows.map((r) => r.map((c) => String(c)).join(","))].join("\n");
  return new NextResponse("\uFEFF" + body, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}

// CSV export of affiliate reports for admins. Guarded by the reports permission.
export async function GET(request: Request) {
  await requireAdmin(PERMISSIONS.partnersReports);

  const type = new URL(request.url).searchParams.get("type") ?? "partners";

  if (type === "sales") {
    const sales = await prisma.affiliateSale.findMany({ orderBy: { createdAt: "desc" } });
    const partnerIds = [...new Set(sales.map((s) => s.partnerId))];
    const partners = partnerIds.length
      ? await prisma.partnerProfile.findMany({ where: { id: { in: partnerIds } }, select: { id: true, code: true } })
      : [];
    const codeMap = new Map(partners.map((p) => [p.id, p.code]));
    return csvResponse(
      ["sale_id", "partner_code", "user_id", "gross_toman", "eligible_toman", "date"],
      sales.map((s) => [
        s.id,
        codeMap.get(s.partnerId) ?? "",
        s.userId,
        s.grossToman,
        s.eligibleToman,
        s.createdAt.toISOString(),
      ]),
      "affiliate-sales.csv",
    );
  }

  if (type === "commissions") {
    const commissions = await prisma.partnerCommission.findMany({ orderBy: { createdAt: "desc" } });
    const partnerIds = [...new Set(commissions.map((c) => c.partnerId))];
    const partners = partnerIds.length
      ? await prisma.partnerProfile.findMany({ where: { id: { in: partnerIds } }, select: { id: true, code: true } })
      : [];
    const codeMap = new Map(partners.map((p) => [p.id, p.code]));
    return csvResponse(
      ["commission_id", "partner_code", "sale_id", "rate_percent", "amount_toman", "status", "created_at"],
      commissions.map((c) => [
        c.id,
        codeMap.get(c.partnerId) ?? "",
        c.saleId,
        Math.round(c.rateBps / 100),
        c.amountToman,
        c.status,
        c.createdAt.toISOString(),
      ]),
      "affiliate-commissions.csv",
    );
  }

  // default: partners
  const partners = await prisma.partnerProfile.findMany({ orderBy: { createdAt: "desc" } });
  return csvResponse(
    ["partner_id", "code", "first_name", "last_name", "phone", "status", "commission_percent", "created_at"],
    partners.map((p) => [
      p.id,
      p.code,
      p.firstName,
      p.lastName,
      p.phone ?? "",
      p.status,
      p.commissionBps != null ? Math.round(p.commissionBps / 100) : "",
      p.createdAt.toISOString(),
    ]),
    "partners.csv",
  );
}
