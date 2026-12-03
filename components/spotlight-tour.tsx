"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { faNum } from "@/lib/format";

export type TourStep = {
  /** CSS selector of the element to spotlight, e.g. "[data-tour='home-stats']". */
  target: string;
  title: string;
  body: string;
};

type Rect = { top: number; left: number; width: number; height: number };

const EVT = "bylify:tour:replay";

/** Clear every persisted tour flag and reload so all tours can be replayed. */
export function replayAllTours() {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith("bylify:tour:")) keys.push(key);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
  window.location.reload();
}

/**
 * Mobile-first spotlight/coach-mark tour. Dims everything but the current
 * target (via a huge box-shadow cutout), shows a clamped tooltip card, and
 * persists completion in localStorage. Listen for the `bylify:tour:replay`
 * window event to restart it in place.
 */
export function SpotlightTour({
  steps,
  storageKey,
  autoStart = true,
}: {
  steps: TourStep[];
  storageKey: string;
  autoStart?: boolean;
}) {
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const currentTarget = useRef<Element | null>(null);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(storageKey, "done");
    } catch {
      /* ignore */
    }
    setActive(false);
    setRect(null);
  }, [storageKey]);

  const start = useCallback(() => {
    if (steps.length === 0) return;
    setIndex(0);
    setActive(true);
  }, [steps.length]);

  // Auto-start on first visit (after a short delay so layout settles).
  useEffect(() => {
    if (!autoStart) return;
    let done = false;
    try {
      done = localStorage.getItem(storageKey) === "done";
    } catch {
      done = false;
    }
    if (done) return;
    const t = setTimeout(() => setActive(true), 700);
    return () => clearTimeout(t);
  }, [autoStart, storageKey]);

  // Manual replay (only replays this tour in place).
  useEffect(() => {
    const handler = () => start();
    window.addEventListener(EVT, handler);
    return () => window.removeEventListener(EVT, handler);
  }, [start]);

  const measure = useCallback(() => {
    if (!active) return;
    const step = steps[index];
    if (!step) return;
    const el = document.querySelector(step.target);
    currentTarget.current = el;
    if (!el) {
      // Skip missing targets gracefully (advance or finish).
      setRect(null);
      return;
    }
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [active, index, steps]);

  useEffect(() => {
    // Measurement legitimately writes layout state; the guard inside `measure`
    // prevents work when the tour is inactive.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    measure();
    if (!active) return;
    const id = window.setTimeout(measure, 350); // after smooth scroll
    return () => window.clearTimeout(id);
  }, [measure, active]);

  useEffect(() => {
    if (!active) return;
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [active, measure]);

  if (!active) return null;
  const step = steps[index];
  if (!step) return null;

  const pad = 10;
  const hole = rect
    ? {
        top: rect.top - pad,
        left: rect.left - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }
    : null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 360;
  const vh = typeof window !== "undefined" ? window.innerHeight : 640;
  const cardWidth = Math.min(340, vw - 24);

  // Position tooltip below the hole when there's room, otherwise above.
  let cardTop = vh / 2 - 90;
  let cardLeft = (vw - cardWidth) / 2;
  if (hole) {
    const spaceBelow = vh - (hole.top + hole.height);
    cardTop =
      spaceBelow > 200
        ? hole.top + hole.height + 14
        : Math.max(12, hole.top - 190);
    cardLeft = Math.min(
      Math.max(12, hole.left + hole.width / 2 - cardWidth / 2),
      vw - cardWidth - 12,
    );
  }

  const isLast = index >= steps.length - 1;

  return (
    <div className="fixed inset-0 z-[95]" role="dialog" aria-modal="true" aria-label={step.title}>
      {/* Click blocker + optional dim fallback when no target found */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {hole ? (
        <div
          className="pointer-events-none absolute rounded-2xl ring-2 ring-brand transition-all duration-300"
          style={{
            top: hole.top,
            left: hole.left,
            width: hole.width,
            height: hole.height,
            boxShadow: "0 0 0 9999px rgba(3, 12, 9, 0.66)",
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/60" />
      )}

      <div
        className="absolute rounded-3xl border border-line bg-surface p-4 shadow-2xl"
        style={{ top: cardTop, left: cardLeft, width: cardWidth }}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
            مرحله {faNum(index + 1)} از {faNum(steps.length)}
          </span>
          <button
            type="button"
            onClick={finish}
            aria-label="بستن راهنما"
            className="grid size-7 place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>
        <h3 className="mt-2.5 text-base font-extrabold text-ink">{step.title}</h3>
        <p className="mt-1.5 text-[13px] leading-6 text-muted">{step.body}</p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={finish}
            className="rounded-xl px-3 py-2 text-xs font-semibold text-muted transition hover:bg-surface-2"
          >
            رد کردن
          </button>
          <div className="flex items-center gap-2">
            {index > 0 ? (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-xs font-bold text-ink transition hover:bg-surface-2"
              >
                <ArrowRight className="size-3.5" />
                قبلی
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => (isLast ? finish() : setIndex((i) => i + 1))}
              className="flex items-center gap-1 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-on-brand transition hover:opacity-90"
            >
              {isLast ? "پایان" : "بعدی"}
              {isLast ? null : <ArrowLeft className="size-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
