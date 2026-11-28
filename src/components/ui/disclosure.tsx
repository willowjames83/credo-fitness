"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface DisclosureProps {
  /** The trigger's text. */
  title: ReactNode;
  /** A short value at the right of the row (mono), e.g. "6" or "42 hard sets". */
  value?: ReactNode;
  children: ReactNode;
  /**
   * `row` (default): a 52 px list row, for use inside a ListGroup or a card.
   * `card`: the same row in its own bordered card, content under a hairline.
   * `quiet`: a small text-2 trigger for secondary detail under a paragraph or form.
   */
  variant?: "row" | "card" | "quiet";
  defaultOpen?: boolean;
  /** Controlled open state. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  /** Classes for the revealed content's wrapper. */
  contentClassName?: string;
  "data-testid"?: string;
}

/**
 * Detail on demand: a real button with `aria-expanded`/`aria-controls` that shows its content in
 * place. The chevron turns without motion under reduced motion; content appears without animation.
 * The content is not rendered while closed.
 */
export function Disclosure({
  title,
  value,
  children,
  variant = "row",
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  className,
  contentClassName,
  "data-testid": testId,
}: DisclosureProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const id = useId();
  const toggle = () => {
    const next = !open;
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };
  const chevron = (
    <ChevronDown
      aria-hidden
      className={cn(
        "shrink-0 text-text-3 transition-transform duration-150 ease-out motion-reduce:transition-none",
        variant === "quiet" ? "size-4" : "size-[18px]",
        open && "rotate-180",
      )}
    />
  );

  if (variant === "quiet") {
    return (
      <div className={className} data-testid={testId}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={toggle}
          className="-mx-1 inline-flex min-h-11 items-center gap-1 rounded-control px-1 text-13 font-semibold text-text-2 hover:text-text"
        >
          {title}
          {chevron}
        </button>
        {open ? (
          <div id={id} className={cn("pb-2", contentClassName)}>
            {children}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn(variant === "card" && "overflow-hidden rounded-card border border-border bg-surface", className)} data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className="flex min-h-13 w-full items-center gap-3 px-4 text-left transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
      >
        <span className="min-w-0 flex-1 text-15 font-medium text-text">{title}</span>
        {value != null ? <span className="shrink-0 font-mono text-13 text-text-2">{value}</span> : null}
        {chevron}
      </button>
      {open ? (
        <div id={id} className={cn(variant === "card" ? "border-t border-border p-4" : "px-4 pb-4", contentClassName)}>
          {children}
        </div>
      ) : null}
    </div>
  );
}
