import { cn } from "@/lib/cn";

export interface SpinnerProps {
  /** Diameter in px. Default 18. */
  size?: number;
  className?: string;
  /** Accessible label. Pass `null` when a parent already announces the busy state. */
  label?: string | null;
}

/** Indeterminate activity indicator. Inherits `currentColor`. */
export function Spinner({ size = 18, className, label = "Loading" }: SpinnerProps) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      className={cn("inline-flex shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-full animate-spin">
        <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
        <path
          d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
