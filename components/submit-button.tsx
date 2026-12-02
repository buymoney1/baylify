"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/**
 * Submit button that reflects the nearest <form>'s pending state.
 *
 * Use inside any <form action={serverAction}> (server or client component):
 * it reads `useFormStatus()` so the browser shows a spinner + shimmer the
 * moment a submit is registered, and disables itself to prevent double posts.
 *
 * - `pendingText` replaces the label while pending (keeps text buttons tidy).
 * - `iconOnly` swaps the children for just a spinner (for square icon buttons).
 */
export function SubmitButton({
  children,
  className = "",
  pendingText,
  iconOnly = false,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: ReactNode;
  pendingText?: string;
  iconOnly?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      {...rest}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      data-pending={pending || undefined}
      className={`relative overflow-hidden ${pending ? "shimmer" : ""} ${className}`}
    >
      {pending ? (
        <>
          <Loader2
            className={iconOnly ? "size-4 animate-spin" : "size-4 shrink-0 animate-spin"}
            aria-hidden="true"
          />
          {iconOnly ? null : (pendingText ?? children)}
        </>
      ) : (
        children
      )}
    </button>
  );
}
