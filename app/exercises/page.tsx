import { Suspense } from "react";
import Link from "next/link";
import { Dumbbell, LibraryBig, Search, SlidersHorizontal, X } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { faNum } from "@/lib/format";
import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  EQUIPMENT_LABELS,
  EXERCISE_PAGE_SIZE,
  MUSCLE_FILTER_OPTIONS,
  MUSCLE_LABELS,
  buildExerciseQuery,
  listExercises,
  parseExerciseFilters,
  type ExerciseListItem,
} from "@/lib/exercises";

type SearchParams = Record<string, string | string[] | undefined>;

export default function ExercisesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <div className="min-h-dvh pb-28 lg:pb-12">
      <Suspense fallback={<ListSkeleton />}>
        <ExercisesContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ExercisesContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const filters = parseExerciseFilters(sp);
  const data = await listExercises(filters);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo />
            <span className="hidden text-xl font-extrabold tracking-tight text-ink sm:block">
              Bylify
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-brand">
              <LibraryBig className="size-4" />
              مرجع حرکات
            </p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              بانک حرکات
            </h1>
          </div>
          <p className="text-sm text-muted">
            {faNum(data.total)} حرکت
          </p>
        </div>

        <FilterBar filters={filters} />

        {data.items.length === 0 ? (
          <div className="card mt-8 grid place-items-center p-12 text-center">
            <SlidersHorizontal className="size-8 text-muted" />
            <p className="mt-3 text-base font-bold text-ink">حرکتی پیدا نشد</p>
            <p className="mt-1 text-sm text-muted">فیلترها را تغییر بده یا جستجو را پاک کن.</p>
            <Link
              href="/exercises"
              className="mt-4 rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition hover:opacity-90"
            >
              پاک کردن فیلترها
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {data.items.map((item) => (
                <ExerciseCard key={item.slug} item={item} />
              ))}
            </div>
            <Pagination
              page={data.page}
              pageCount={data.pageCount}
              filters={filters}
            />
          </>
        )}
      </main>
      <BottomNav />
    </>
  );
}

function FilterBar({
  filters,
}: {
  filters: ReturnType<typeof parseExerciseFilters>;
}) {
  const hasFilters =
    filters.q ||
    filters.muscle ||
    filters.equipment ||
    filters.category ||
    filters.difficulty ||
    filters.bodyweight ||
    filters.calisthenics;

  return (
    <form method="get" action="/exercises" className="card mt-5 p-4">
      <div className="relative">
        <Search className="pointer-events-none absolute inset-y-0 start-4 my-auto size-4 text-muted" />
        <input
          type="search"
          name="q"
          defaultValue={filters.q ?? ""}
          placeholder="جستجوی نام حرکت…"
          className="w-full rounded-2xl border border-line bg-surface-2 py-3 pe-4 ps-11 text-sm text-ink outline-none transition focus:border-brand focus:bg-surface"
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SelectField
          name="muscle"
          placeholder="همه عضلات"
          defaultValue={filters.muscle ?? ""}
          options={MUSCLE_FILTER_OPTIONS as unknown as [string, string][]}
        />
        <SelectField
          name="equipment"
          placeholder="همه تجهیزات"
          defaultValue={filters.equipment ?? ""}
          options={Object.entries(EQUIPMENT_LABELS)}
        />
        <SelectField
          name="category"
          placeholder="همه انواع"
          defaultValue={filters.category ?? ""}
          options={Object.entries(CATEGORY_LABELS)}
        />
        <SelectField
          name="difficulty"
          placeholder="همه سطوح"
          defaultValue={filters.difficulty ?? ""}
          options={Object.entries(DIFFICULTY_LABELS)}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <ToggleOption name="bodyweight" label="فقط وزن بدن" checked={filters.bodyweight} />
          <ToggleOption name="calisthenics" label="فقط کلستنیکس" checked={filters.calisthenics} />
        </div>
        <div className="flex items-center gap-2">
          {hasFilters ? (
            <Link
              href="/exercises"
              className="flex items-center gap-1 rounded-2xl px-3 py-2.5 text-sm font-semibold text-muted transition hover:text-ink"
            >
              <X className="size-4" />
              پاک کردن
            </Link>
          ) : null}
          <button
            type="submit"
            className="rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition hover:opacity-90"
          >
            اعمال فیلتر
          </button>
        </div>
      </div>
    </form>
  );
}

function SelectField({
  name,
  placeholder,
  defaultValue,
  options,
}: {
  name: string;
  placeholder: string;
  defaultValue: string;
  options: [string, string][];
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      className="w-full rounded-2xl border border-line bg-surface-2 px-3 py-3 text-sm text-ink outline-none transition focus:border-brand focus:bg-surface"
    >
      <option value="">{placeholder}</option>
      {options.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}

function ToggleOption({
  name,
  label,
  checked,
}: {
  name: string;
  label: string;
  checked: boolean;
}) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2 text-sm font-medium text-ink">
      <input
        type="checkbox"
        name={name}
        value="1"
        defaultChecked={checked}
        className="size-4 accent-[var(--brand)]"
      />
      {label}
    </label>
  );
}

function ExerciseCard({ item }: { item: ExerciseListItem }) {
  const muscle = item.primaryMuscles[0];
  const muscleLabel = muscle ? MUSCLE_LABELS[muscle] : null;
  const equipment = item.equipment[0];
  const equipmentLabel = equipment ? EQUIPMENT_LABELS[equipment] : null;
  const media = item.gifUrl ?? item.imageUrl;

  return (
    <Link
      href={`/exercises/${item.slug}`}
      className="card group overflow-hidden transition hover:border-brand/40"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-surface-2">
        {media ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={media}
            alt={item.name}
            loading="lazy"
            className="size-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="grid size-full place-items-center text-muted">
            <Dumbbell className="size-7" />
          </div>
        )}
        {item.isCalisthenics ? (
          <span className="absolute start-2 top-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-on-brand">
            کلستنیکس
          </span>
        ) : null}
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-bold text-ink">{item.nameFa ?? item.name}</p>
        <p className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-muted">
          {muscleLabel ? <span>{muscleLabel}</span> : null}
          {equipmentLabel ? <span>· {equipmentLabel}</span> : null}
        </p>
      </div>
    </Link>
  );
}

function Pagination({
  page,
  pageCount,
  filters,
}: {
  page: number;
  pageCount: number;
  filters: ReturnType<typeof parseExerciseFilters>;
}) {
  if (pageCount <= 1) return null;

  const prevHref = `/exercises${buildExerciseQuery(filters, page - 1)}`;
  const nextHref = `/exercises${buildExerciseQuery(filters, page + 1)}`;

  return (
    <div className="mt-8 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link
          href={prevHref}
          className="rounded-2xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-surface-2"
        >
          قبلی
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted">
        صفحه {faNum(page)} از {faNum(pageCount)}
      </span>
      {page < pageCount ? (
        <Link
          href={nextHref}
          className="rounded-2xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-surface-2"
        >
          بعدی
        </Link>
      ) : (
        <span />
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <div className="h-9 w-48 animate-pulse rounded-xl bg-surface-2" />
      <div className="mt-5 h-40 animate-pulse rounded-card bg-surface-2" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: EXERCISE_PAGE_SIZE }).map((_, i) => (
          <div key={i} className="aspect-square animate-pulse rounded-card bg-surface-2" />
        ))}
      </div>
    </div>
  );
}
