"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

export function CopyField({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("لینک کپی شد.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("کپی ناموفق بود.");
    }
  }

  async function share() {
    try {
      if (typeof navigator !== "undefined" && "share" in navigator) {
        await navigator.share({ title: label ?? "بایلیفای", text: "با لینک من بایلیفای را امتحان کن", url: value });
      } else {
        await copy();
      }
    } catch {
      /* user cancelled */
    }
  }

  return (
    <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 p-1.5">
      <input
        readOnly
        value={value}
        dir="ltr"
        className="min-w-0 flex-1 bg-transparent px-2 text-xs text-ink outline-none"
      />
      <button
        type="button"
        onClick={copy}
        className="grid size-9 place-items-center rounded-xl bg-surface text-ink hover:bg-surface-2"
        aria-label="کپی"
      >
        {copied ? <Check className="size-4 text-brand" /> : <Copy className="size-4" />}
      </button>
      <button
        type="button"
        onClick={share}
        className="grid size-9 place-items-center rounded-xl bg-brand text-on-brand hover:opacity-90"
        aria-label="اشتراک‌گذاری"
      >
        <Share2 className="size-4" />
      </button>
    </div>
  );
}
