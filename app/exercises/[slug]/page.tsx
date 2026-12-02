import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Tag } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  EQUIPMENT_LABELS,
  MUSCLE_LABELS,
  getExerciseBySlug,
} from "@/lib/exercises";

type Params = { slug: string };

export default function ExerciseDetailPage({
  params,
}: {
  params: Promise<Params>;
}) {
  return (
    <div className="min-h-dvh pb-28 lg:pb-12">
      <Suspense fallback={<DetailSkeleton />}>
        <DetailContent params={params} />
      </Suspense>
    </div>
  );
}

async function DetailContent({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const exercise = await getExerciseBySlug(slug);
  if (!exercise) notFound();

  const media = exercise.gifUrl ?? exercise.imageUrl;

  // Prefer the Persian guide; fall back to English only if Persian is missing.
  const instructions = (exercise.instructions ?? {}) as Record<string, unknown>;
  const steps = (exercise.instructionSteps ?? {}) as Record<string, unknown>;
  const instructionText =
    typeof instructions.fa === "string"
      ? instructions.fa
      : typeof instructions.en === "string"
        ? instructions.en
        : null;
  const stepList = Array.isArray(steps.fa)
    ? (steps.fa as string[])
    : Array.isArray(steps.en)
      ? (steps.en as string[])
      : [];
  const stepDir = Array.isArray(steps.fa) ? "rtl" : "ltr";

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/exercises"
            className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition hover:bg-surface-2"
          >
            <ArrowRight className="size-4" />
            حرکات
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 pt-5 sm:px-6">
        <div className="card overflow-hidden">
          <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
            {media ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={media}
                alt={exercise.name}
                className="size-full object-contain"
              />
            ) : (
              <div className="grid size-full place-items-center text-muted">
                تصویری موجود نیست
              </div>
            )}
          </div>
          <div className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
                {CATEGORY_LABELS[exercise.category]}
              </span>
              {exercise.difficulty ? (
                <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted">
                  {DIFFICULTY_LABELS[exercise.difficulty]}
                </span>
              ) : null}
              {exercise.isCalisthenics ? (
                <span className="rounded-full bg-brand px-3 py-1 text-xs font-bold text-on-brand">
                  کلستنیکس
                </span>
              ) : null}
            </div>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink">
              {exercise.nameFa ?? exercise.name}
            </h1>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InfoRow
                label="عضله اصلی"
                value={exercise.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join("، ") || "—"}
              />
              <InfoRow
                label="عضلات ثانویه"
                value={exercise.secondaryMuscles.map((m) => MUSCLE_LABELS[m]).join("، ") || "—"}
              />
              <InfoRow
                label="تجهیزات"
                value={exercise.equipment.map((e) => EQUIPMENT_LABELS[e]).join("، ") || "—"}
              />
              <InfoRow label="بخش بدن" value={exercise.bodyPart ?? "—"} />
            </div>
          </div>
        </div>

        <section className="card mt-4 p-5">
          <h2 className="text-lg font-extrabold text-ink">نحوه اجرا</h2>
          {stepList.length ? (
            <ol className="mt-3 space-y-2" dir={stepDir}>
              {stepList.map((step, index) => (
                <li key={index} className="flex gap-3 text-sm leading-6 text-ink">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          ) : instructionText ? (
            <p className="mt-3 text-sm leading-7 text-ink" dir={stepDir}>
              {instructionText}
            </p>
          ) : (
            <p className="mt-3 text-sm text-muted">دستورالعملی ثبت نشده است.</p>
          )}
        </section>

        <section className="card mt-4 mb-4 flex items-start gap-3 p-5">
          <Tag className="mt-0.5 size-4 shrink-0 text-muted" />
          <div className="text-xs leading-6 text-muted">
            <p className="font-semibold text-ink">منبع و مجوز رسانه</p>
            <p className="mt-1">{exercise.mediaAttribution ?? "—"}</p>
            {exercise.mediaLicenseNotes ? (
              <p className="mt-1">{exercise.mediaLicenseNotes}</p>
            ) : null}
          </div>
        </section>
      </main>
      <BottomNav />
    </>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-5 sm:px-6">
      <div className="card aspect-video animate-pulse bg-surface-2" />
      <div className="mt-4 h-40 animate-pulse rounded-card bg-surface-2" />
    </div>
  );
}
