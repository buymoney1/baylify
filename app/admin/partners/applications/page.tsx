import { ClipboardList, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS } from "@/lib/admin-auth";
import { reviewApplication } from "../actions";
import { SectionCard, Badge, EmptyState, TabLink } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { APPLICATION_STATUS_LABEL, APPLICATION_STATUS_TONE } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";
import { formatIban } from "@/lib/iban";


const TABS = ["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED", "NEEDS_CORRECTION"] as const;

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdmin(PERMISSIONS.partnersApplications);
  const sp = await searchParams;
  const active = (TABS as readonly string[]).includes(sp.status ?? "") ? (sp.status as string) : "PENDING";

  const applications = await prisma.partnerApplication.findMany({
    where: { status: active as never },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <TabLink key={t} href={`/admin/partners/applications?status=${t}`} active={t === active}>
            {APPLICATION_STATUS_LABEL[t]}
          </TabLink>
        ))}
      </div>

      {applications.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {applications.map((a) => (
            <SectionCard key={a.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-ink">
                    {a.firstName} {a.lastName}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {faDate(a.createdAt)} • <span className="tnum" dir="ltr">{a.phone}</span>
                  </p>
                </div>
                <Badge tone={APPLICATION_STATUS_TONE[a.status]}>{APPLICATION_STATUS_LABEL[a.status]}</Badge>
              </div>

              <dl className="mt-3 space-y-1.5 text-xs">
                <Row label="ایمیل" value={a.email ?? "—"} dir="ltr" />
                <Row label="شبا" value={formatIban(a.iban)} dir="ltr" mono />
                <Row label="صاحب حساب" value={a.accountHolder} />
                <Row label="بانک" value={a.bankName} />
                {a.city ? <Row label="شهر" value={a.city} /> : null}
                {a.activityField ? <Row label="زمینه فعالیت" value={a.activityField} /> : null}
                {a.promotionMethods ? <Row label="روش تبلیغ" value={a.promotionMethods} /> : null}
                {a.socialLinks ? (
                  <div className="flex items-start gap-2">
                    <dt className="w-24 shrink-0 text-muted">شبکه اجتماعی</dt>
                    <dd className="min-w-0 flex-1">
                      <a href={a.socialLinks} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-brand" dir="ltr">
                        <ExternalLink className="size-3 shrink-0" /> {a.socialLinks}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {a.rejectionReason ? <Row label="دلیل رد" value={a.rejectionReason} /> : null}
                {a.reviewNote ? <Row label="یادداشت" value={a.reviewNote} /> : null}
              </dl>

              <form action={reviewApplication} className="mt-4 space-y-2 border-t border-line pt-3">
                <input type="hidden" name="id" value={a.id} />
                <input
                  name="reason"
                  placeholder="دلیل/توضیح (برای رد یا نیازمند اصلاح)"
                  className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink outline-none focus:border-brand"
                />
                <div className="flex flex-wrap gap-2">
                  {a.status !== "APPROVED" ? (
                    <SubmitButton name="decision" value="APPROVE" pendingText="…" className="rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-on-brand">
                      تأیید
                    </SubmitButton>
                  ) : null}
                  {a.status !== "UNDER_REVIEW" ? (
                    <SubmitButton name="decision" value="UNDER_REVIEW" pendingText="…" className="rounded-xl bg-surface-2 px-3 py-1.5 text-xs font-bold text-ink">
                      در حال بررسی
                    </SubmitButton>
                  ) : null}
                  <SubmitButton name="decision" value="NEEDS_CORRECTION" pendingText="…" className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                    نیازمند اصلاح
                  </SubmitButton>
                  <SubmitButton name="decision" value="REJECT" pendingText="…" className="rounded-xl bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-300">
                    رد
                  </SubmitButton>
                </div>
              </form>
            </SectionCard>
          ))}
        </div>
      ) : (
        <SectionCard>
          <EmptyState icon={ClipboardList} title="درخواستی در این وضعیت نیست" />
        </SectionCard>
      )}
    </div>
  );
}

function Row({ label, value, dir, mono }: { label: string; value: string; dir?: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="w-24 shrink-0 text-muted">{label}</dt>
      <dd className={`min-w-0 flex-1 break-words text-ink ${mono ? "font-mono" : ""}`} dir={dir}>
        {value}
      </dd>
    </div>
  );
}
