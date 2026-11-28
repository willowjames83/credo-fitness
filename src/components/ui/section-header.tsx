import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SectionHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** A small ghost button or link on the right, e.g. "See all". */
  action?: ReactNode;
  /** Heading level. Default h2. */
  as?: "h2" | "h3";
  className?: string;
}

/** Small-caps section label with an optional trailing action. */
export function SectionHeader({ title, description, action, as: Heading = "h2", className }: SectionHeaderProps) {
  return (
    <div
      className={cn(
        "flex justify-between gap-4 pb-3",
        description ? "items-end" : "min-h-9 items-center",
        className,
      )}
    >
      <div className="min-w-0">
        <Heading className="label-caps text-text-2">{title}</Heading>
        {description ? <p className="mt-1 text-13 text-text-3">{description}</p> : null}
      </div>
      {action ? <div className="-mr-2 shrink-0 text-13">{action}</div> : null}
    </div>
  );
}
