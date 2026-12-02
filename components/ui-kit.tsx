import type { ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

// Shared, theme-aware building blocks for the affiliate + admin surfaces.
// Kept intentionally small and dependency-free.

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  accent?: boolean;
}) {
  return (
    <div
      className={`card p-4 ${accent ? "bg-brand text-on-brand ring-1 ring-brand" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`text-xs font-medium ${accent ? "text-on-brand/80" : "text-muted"}`}>
          {label}
        </p>
        {Icon ? (
          <Icon
            className={`size-4 ${accent ? "text-on-brand/80" : "text-brand"}`}
            strokeWidth={2}
          />
        ) : null}
      </div>
      <p className={`mt-2 text-2xl font-extrabold tnum ${accent ? "text-on-brand" : "text-ink"}`}>
        {value}
      </p>
      {hint ? (
        <p className={`mt-1 text-[11px] ${accent ? "text-on-brand/70" : "text-muted"}`}>{hint}</p>
      ) : null}
    </div>
  );
}

type Tone = "brand" | "amber" | "red" | "sky" | "gray" | "green";

const TONES: Record<Tone, string> = {
  brand: "bg-brand-soft text-brand",
  green: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  red: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  gray: "bg-surface-2 text-muted",
};

export function Badge({
  children,
  tone = "gray",
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title ? <h2 className="text-lg font-extrabold text-ink">{title}</h2> : null}
            {description ? <p className="mt-1 text-xs text-muted">{description}</p> : null}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line px-4 py-10 text-center">
      {Icon ? (
        <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Icon className="size-6" />
        </span>
      ) : null}
      <p className="text-sm font-bold text-ink">{title}</p>
      {description ? <p className="max-w-sm text-xs text-muted">{description}</p> : null}
      {action}
    </div>
  );
}

/** Simple inline bar chart from real numeric data, no external library. */
export function MiniBarChart({
  data,
  height = 120,
  formatValue,
}: {
  data: { label: string; value: number }[];
  height?: number;
  formatValue?: (v: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.map((d, i) => {
        const h = Math.round((d.value / max) * (height - 24));
        return (
          <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
            <div
              className="w-full rounded-t-md bg-brand/85 transition-all"
              style={{ height: Math.max(2, h) }}
              title={formatValue ? formatValue(d.value) : String(d.value)}
            />
            <span className="text-[9px] text-muted">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TabLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
        active ? "bg-brand text-on-brand" : "bg-surface-2 text-muted hover:text-ink"
      }`}
    >
      {children}
    </Link>
  );
}
