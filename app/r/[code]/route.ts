import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveReferralCode, getAffiliateSettings, REF_COOKIE } from "@/lib/affiliate";
import { randomToken } from "@/lib/security";

// Public referral entry point: /r/<code>  → sets attribution cookie, records a
// click, then redirects home. Code must resolve to an ACTIVE partner/link.

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const home = new URL("/", request.url);

  const resolved = await resolveReferralCode(code).catch(() => null);
  if (!resolved) {
    return NextResponse.redirect(home);
  }

  try {
    const settings = await getAffiliateSettings();
    const ua = request.headers.get("user-agent") ?? "";
    const isSuspicious = /bot|crawl|spider|preview|headless/i.test(ua);

    const existingVisitor = request.cookies.get("bylify_vid")?.value ?? randomToken(8);

    // De-dupe rapid repeat clicks from the same visitor within 30 minutes.
    const recent = await prisma.referralClick.findFirst({
      where: {
        partnerId: resolved.partnerId,
        linkId: resolved.linkId ?? undefined,
        visitorId: existingVisitor,
        createdAt: { gte: new Date(Date.now() - 30 * 60_000) },
      },
      select: { id: true },
    });

    if (!recent) {
      await prisma.referralClick.create({
        data: {
          partnerId: resolved.partnerId,
          linkId: resolved.linkId ?? undefined,
          visitorId: existingVisitor,
          ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined,
          userAgent: ua.slice(0, 400) || undefined,
          referrer: request.headers.get("referer")?.slice(0, 400) || undefined,
          isSuspicious,
        },
      });
    }

    const response = NextResponse.redirect(home);
    const maxAge = Math.max(1, settings.referralCookieDays) * 86_400;
    response.cookies.set(REF_COOKIE, code, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge,
    });
    response.cookies.set("bylify_vid", existingVisitor, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 365 * 86_400,
    });
    return response;
  } catch (error) {
    console.error("referral track failed", error);
    return NextResponse.redirect(home);
  }
}
