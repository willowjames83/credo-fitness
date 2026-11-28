import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  /** A lucide icon element, e.g. `<Dumbbell />`. */
  icon?: ReactNode;
  title: ReactNode;
  /** One or two sentences saying what to do next. */
  body?: ReactNode;
  /** Usually one `<Button>`. */
  action?: ReactNode;
  /** `card` draws a dashed frame; `plain` sits on the page. */
  variant?: "card" | "plain";
  className?: string;
}

/** Honest empty state: what is missing and the one thing to do about it. */
export function EmptyState({ icon, title, body, action, variant = "card", className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center px-6 py-10 text-center",
        variant === "card" && "rounded-card border border-dashed border-border-strong/45",
        className,
      )}
    >
      {icon ? (
        <div className="mb-5 flex size-12 items-center justify-center rounded-full bg-surface-2 text-text-2 [&_svg]:size-[22px] [&_svg]:stroke-[1.75]">
          {icon}
        </div>
      ) : null}
      <h2 className="font-display display-tight text-30 text-balance text-text">{title}</h2>
      {body ? <p className="mt-2 max-w-[34ch] text-15 text-pretty text-text-2">{body}</p> : null}
      {action ? <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
