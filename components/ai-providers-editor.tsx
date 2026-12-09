"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

export type AiProviderDraft = {
  id: string;
  name: string;
  baseUrl: string;
  /** One key per line. */
  apiKeys: string;
  /** One model per line; the order is the runtime priority. */
  models: string;
  enabled: boolean;
};

const inputCls = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink";

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `provider-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyProvider(): AiProviderDraft {
  return { id: newId(), name: "", baseUrl: "", apiKeys: "", models: "", enabled: true };
}

/** Payload written into the hidden `providers` field of the settings form. */
function serialize(providers: AiProviderDraft[]) {
  return providers.map((p) => ({
    id: p.id,
    name: p.name,
    baseUrl: p.baseUrl,
    apiKeys: p.apiKeys,
    models: p.models,
    enabled: p.enabled,
  }));
}

/**
 * Admin editor for multiple OpenAI-compatible AI services.
 *
 * The list order is the priority: the top service is tried first, then the
 * models inside it top-to-bottom before moving to the next service. Values are
 * serialized as JSON into a hidden input so the enclosing server action can
 * persist them without one field name per row.
 */
export function AiProvidersEditor({
  initial,
  defaultBaseUrl,
}: {
  initial: AiProviderDraft[];
  defaultBaseUrl: string;
}) {
  const [providers, setProviders] = useState<AiProviderDraft[]>(
    initial.length ? initial : [emptyProvider()],
  );

  function update(id: string, patch: Partial<AiProviderDraft>) {
    setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function move(index: number, delta: -1 | 1) {
    setProviders((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function remove(id: string) {
    setProviders((prev) => (prev.length <= 1 ? prev : prev.filter((p) => p.id !== id)));
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name="providers" value={JSON.stringify(serialize(providers))} />

      {providers.map((provider, index) => (
        <div
          key={provider.id}
          className={`rounded-2xl border p-3 ${
            provider.enabled ? "border-line bg-surface-2/60" : "border-dashed border-line bg-surface-2/30 opacity-70"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-lg bg-brand text-xs font-extrabold text-on-brand">
                {index + 1}
              </span>
              <p className="text-xs font-bold text-ink">
                اولویت {index + 1}
                {index === 0 ? " (اولین انتخاب)" : ""}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <label className="me-1 flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-muted">
                <input
                  type="checkbox"
                  checked={provider.enabled}
                  onChange={(e) => update(provider.id, { enabled: e.target.checked })}
                  className="size-3.5 accent-[var(--brand)]"
                />
                فعال
              </label>
              <button
                type="button"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label="انتقال به بالا"
                className="grid size-7 place-items-center rounded-lg border border-line bg-surface text-muted transition hover:text-ink disabled:opacity-40"
              >
                <ArrowUp className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === providers.length - 1}
                aria-label="انتقال به پایین"
                className="grid size-7 place-items-center rounded-lg border border-line bg-surface text-muted transition hover:text-ink disabled:opacity-40"
              >
                <ArrowDown className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => remove(provider.id)}
                disabled={providers.length <= 1}
                aria-label="حذف سرویس"
                className="grid size-7 place-items-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 disabled:opacity-40 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">نام سرویس (اختیاری)</label>
              <input
                value={provider.name}
                onChange={(e) => update(provider.id, { name: e.target.value })}
                placeholder="مثلاً GapGPT اصلی"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">آدرس سرویس (Base URL)</label>
              <input
                value={provider.baseUrl}
                onChange={(e) => update(provider.id, { baseUrl: e.target.value })}
                dir="ltr"
                required
                placeholder={defaultBaseUrl}
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">
                کلیدهای API (هر کلید در یک خط)
              </label>
              <textarea
                value={provider.apiKeys}
                onChange={(e) => update(provider.id, { apiKeys: e.target.value })}
                rows={3}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-...\nsk-... (اختیاری)"
                className={`${inputCls} font-mono text-xs`}
              />
              <p className="mt-1 text-[11px] text-muted">
                کلیدها به‌ترتیب امتحان می‌شوند. خالی بماند، برای سرویس پیش‌فرض از کلید سرور استفاده می‌شود.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">
                مدل‌ها به ترتیب اولویت (هر مدل در یک خط)
              </label>
              <textarea
                value={provider.models}
                onChange={(e) => update(provider.id, { models: e.target.value })}
                rows={3}
                dir="ltr"
                spellCheck={false}
                placeholder="deepseek-v4.1-flash\ngemini-2.5-flash-lite"
                className={`${inputCls} font-mono text-xs`}
              />
              <p className="mt-1 text-[11px] text-muted">
                از بالا به پایین امتحان می‌شوند؛ اولین مدلی که خروجی معتبر بدهد برنده است.
              </p>
            </div>
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={() => setProviders((prev) => [...prev, emptyProvider()])}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-surface-2/40 px-3 py-2.5 text-xs font-bold text-muted transition hover:text-ink"
      >
        <Plus className="size-4" />
        افزودن سرویس جدید
      </button>
    </div>
  );
}
