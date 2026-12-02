import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";

// Returns a printable, self-contained HTML copy of a signed contract.
// Ownership is enforced: a partner can only fetch their own signature, an
// admin (any UserRole holder) can fetch any. Users print this to PDF.

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const userId = await getSessionUserId();
  if (!userId) return new NextResponse("Unauthorized", { status: 401 });

  const signature = await prisma.partnerContractSignature.findUnique({ where: { id } });
  if (!signature) return new NextResponse("Not found", { status: 404 });

  const isOwner = signature.userId === userId;
  const isAdmin = (await prisma.userRole.count({ where: { userId } })) > 0;
  if (!isOwner && !isAdmin) return new NextResponse("Forbidden", { status: 403 });

  const signedAtFa = new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(signature.signedAt);

  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<title>${esc(signature.contractTitle)} — نسخه ${signature.contractVersion}</title>
<style>
  body{font-family:Vazirmatn,Tahoma,sans-serif;max-width:800px;margin:32px auto;padding:0 20px;color:#17231e;line-height:2;}
  h1{font-size:20px;border-bottom:2px solid #167a5b;padding-bottom:12px;}
  .meta{font-size:12px;color:#75827b;margin-bottom:24px;}
  pre{white-space:pre-wrap;font-family:inherit;font-size:14px;}
  .sign{margin-top:32px;border-top:1px dashed #ccc;padding-top:16px;font-size:13px;}
  .hash{font-size:10px;color:#999;word-break:break-all;direction:ltr;text-align:left;}
</style></head><body>
<h1>${esc(signature.contractTitle)} — نسخه ${signature.contractVersion}</h1>
<div class="meta">تاریخ امضا: ${signedAtFa} • امضاکننده: ${esc(signature.signerName)}</div>
<pre>${esc(signature.renderedBody)}</pre>
<div class="sign">
  <p>این سند به‌عنوان ثبت رضایت و امضای الکترونیکی ذخیره شده است.</p>
  <p class="hash">SHA-256: ${esc(signature.bodyHash)}</p>
</div>
<script>window.onload=function(){/* ready to print */};</script>
</body></html>`;

  const filename = `contract-v${signature.contractVersion}.html`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `inline; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}
