"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type Mode = "light" | "dark" | "system";

const CHANGE_EVENT = "bylify-theme-change";

function getMode(): Mode {
  if (typeof window === "undefined") return "system";
  const value = localStorage.getItem("bylify-theme");
  return value === "light" || value === "dark" || value === "system"
    ? value
    : "system";
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function applyMode(mode: Mode) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = mode === "dark" || (mode === "system" && prefersDark);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const mode = useSyncExternalStore(subscribe, getMode, () => "system" as Mode);

  // Keep the page in sync when the OS theme changes while in "system" mode.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getMode() === "system") applyMode("system");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  function cycle() {
    const current = getMode();
    const next: Mode =
      current === "system" ? "light" : current === "light" ? "dark" : "system";
    localStorage.setItem("bylify-theme", next);
    applyMode(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  const Icon = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;
  const label =
    mode === "dark"
      ? "حالت تیره"
      : mode === "light"
        ? "حالت روشن"
        : "هماهنگ با سیستم";

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={`تغییر پوسته — ${label}`}
      title={label}
      className={`grid size-10 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-surface-2 ${className}`}
    >
      <Icon className="size-[18px]" strokeWidth={1.9} />
    </button>
  );
}
