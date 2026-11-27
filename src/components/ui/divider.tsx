import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface DividerProps {
  /** Optional centred label ("or"). */
  label?: ReactNode;
  vertical?: boolean;
  className?: string;
}

/** Hairline separator. */
export function Divider({ label, vertical, className }: DividerProps) {
  if (vertical) {
    return <span role="separator" aria-orientation="vertical" className={cn("w-px self-stretch bg-border", className)} />;
  }
  if (label) {
    return (
      <div role="separator" className={cn("flex items-center gap-3", className)}>
        <span className="h-px flex-1 bg-border" />
        <span className="label-caps text-text-3">{label}</span>
        <span className="h-px flex-1 bg-border" />
      </div>
    );
  }
  return <hr className={cn("h-px border-0 bg-border", className)} />;
}
