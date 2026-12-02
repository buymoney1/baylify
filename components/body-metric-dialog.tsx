"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { addBodyMetric } from "@/app/actions";

export function BodyMetricDialog({
  label = "ثبت اندازه‌گیری",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  function openDialog() {
    setError(null);
    formRef.current?.reset();
    setOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const result = await addBodyMetric(null, formData);
    setPending(false);

    if (result?.ok) {
      toast.success("اندازه‌گیری ثبت شد");
      setOpen(false);
      router.refresh();
    } else {
      setError(result?.error ?? "ثبت اندازه‌گیری ناموفق بود.");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={
          className ||
          "inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-on-brand transition-opacity hover:opacity-90"
        }
      >
        <Plus className="size-4" strokeWidth={2.4} />
        {label}
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <button
            type="button"
            aria-label="بستن"
            onClick={() => setOpen(false)}
            className="absolute inset-0 cursor-default bg-black/45 backdrop-blur-sm"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="metric-title"
            className="relative w-full max-w-sm rounded-3xl border border-line bg-surface p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 id="metric-title" className="text-lg font-bold text-ink">
                  ثبت اندازه‌گیری
                </h2>
                <p className="mt-1 text-xs text-muted">
                  وزن و در صورت تمایل درصد چربی را وارد کن.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="بستن"
                className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <form ref={formRef} onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor="weightKg"
                  className="block text-sm font-medium text-ink"
                >
                  وزن (کیلوگرم)
                </label>
                <input
                  id="weightKg"
                  name="weightKg"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="20"
                  max="400"
                  dir="ltr"
                  placeholder="72.5"
                  required
                  className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-start text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="bodyFatPercent"
                  className="block text-sm font-medium text-ink"
                >
                  درصد چربی{" "}
                  <span className="font-normal text-muted">(اختیاری)</span>
                </label>
                <input
                  id="bodyFatPercent"
                  name="bodyFatPercent"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="1"
                  max="70"
                  dir="ltr"
                  placeholder="18"
                  className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-start text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
                />
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300"
                >
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={pending}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3 font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : null}
                {pending ? "در حال ذخیره…" : "ذخیره اندازه‌گیری"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
