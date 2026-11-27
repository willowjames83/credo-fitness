import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Shared label / hint / error frame used by TextField, TextArea, NumberField and Select. */
export function FieldFrame({
  id,
  label,
  hint,
  error,
  hideLabel,
  className,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className={cn("text-13 font-semibold text-text-2", hideLabel && "sr-only")}
      >
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-13 text-danger-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-13 text-text-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function describedBy(id: string, hint?: ReactNode, error?: ReactNode): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

/** Box styles for text-like controls: 48 px tall, 16 px text, hairline border, clear focus. */
export const controlBox =
  "flex w-full items-center gap-2 rounded-control border border-border-strong/55 bg-surface px-3.5 text-16 text-text transition-[border-color,box-shadow] duration-150 " +
  "hover:border-border-strong focus-within:border-text focus-within:shadow-[0_0_0_1px_var(--text)] " +
  "has-[[aria-invalid=true]]:border-danger has-[[aria-invalid=true]]:focus-within:shadow-[0_0_0_1px_var(--danger)] " +
  "has-disabled:opacity-50";

export const controlInput =
  "h-12 min-w-0 flex-1 bg-transparent text-16 text-text outline-none focus-visible:outline-none placeholder:text-text-3 disabled:cursor-not-allowed";
