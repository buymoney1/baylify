"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

const DISMISS_KEY = "bylify:install-dismissed-at";
const COOLDOWN_MS = 1000 * 60 * 60 * 24 * 7; // respectful 7-day cooldown

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Registers the minimal service worker once for installability. */
export function PwaRegister() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* ignore */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) && !/crios|fxios/i.test(ua);
}

/**
 * Minimal bottom install banner. Uses the native prompt on Chromium and shows
 * concise Share → Add to Home Screen instructions on iOS Safari. Auto-hides in
 * standalone mode and respects a 7-day dismissal cooldown.
 */
export function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [ios] = useState(() => isIos());
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone()) return;
    try {
      const last = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
      if (last && Date.now() - last < COOLDOWN_MS) return;
    } catch {
      /* ignore */
    }

    if (isIos()) {
      const t = setTimeout(() => setVisible(true), 2500);
      return () => clearTimeout(t);
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    setDeferred(null);
    dismiss();
  }

  if (!visible) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[70] px-3 pb-safe lg:hidden" dir="rtl">
      <div className="mx-auto mb-20 flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface/95 p-3 shadow-[0_-8px_40px_-16px_rgba(16,64,48,0.35)] backdrop-blur-lg">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
          <Download className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-ink">نصب Bylify روی دستگاه</p>
          <p className="mt-0.5 text-[11px] leading-5 text-muted">
            {ios ? (
              <>
                در Safari روی <Share className="inline size-3" /> بزن و «افزودن به صفحه اصلی» را انتخاب کن.
              </>
            ) : (
              "برای دسترسی سریع‌تر، اپ را نصب کن."
            )}
          </p>
        </div>
        {ios ? (
          <button
            type="button"
            onClick={dismiss}
            className="shrink-0 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand"
          >
            فهمیدم
          </button>
        ) : (
          <button
            type="button"
            onClick={install}
            className="shrink-0 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand"
          >
            نصب
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="بستن"
          className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
