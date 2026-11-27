"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./icon-button";

export interface PageHeaderProps {
  title: ReactNode;
  /** Small-caps line above the title (e.g. a date or section). */
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** Back affordance: an href, or `true` for history back. */
  back?: string | true;
  /** Label for the back button. Default "Back". */
  backLabel?: string;
  /** Icon buttons on the right of the top bar. */
  actions?: ReactNode;
  /** Content under the title (e.g. a SegmentedControl). */
  children?: ReactNode;
  /** Title size: `lg` 44 px (default, top-level screens) or `md` 30 px (detail screens). */
  size?: "lg" | "md";
  className?: string;
}

/**
 * Screen header: a large Instrument Serif title, with a slim sticky bar that shows a compact title
 * once the large one scrolls away. Holds the back button and actions.
 */
export function PageHeader({
  title,
  eyebrow,
  description,
  back,
  backLabel = "Back",
  actions,
  children,
  size = "lg",
  className,
}: PageHeaderProps) {
  const router = useRouter();
  const sentinel = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setCollapsed(entry ? !entry.isIntersecting : false),
      { rootMargin: "-56px 0px 0px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const hasBar = back !== undefined || actions !== undefined;

  return (
    <header className={cn("relative", className)}>
      <div
        className={cn(
          "sticky top-0 z-30 -mx-gutter px-gutter pt-safe transition-[background-color,border-color,backdrop-filter] duration-200 lg:-mx-8 lg:px-8",
          "border-b border-transparent",
          collapsed && "border-border bg-bg/88 backdrop-blur-xl backdrop-saturate-150",
        )}
      >
        <div className={cn("flex h-13 items-center gap-1", !hasBar && !collapsed && "h-4 lg:h-14")}>
          {back !== undefined ? (
            <IconButton
              label={backLabel}
              icon={<ChevronLeft />}
              className="-ml-2.5"
              {...(back === true ? { onClick: () => router.back() } : { href: back })}
            />
          ) : null}
          <div
            aria-hidden={!collapsed}
            className={cn(
              "min-w-0 flex-1 truncate text-17 font-semibold text-text transition-[opacity,transform] duration-200 ease-out",
              collapsed ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
              back !== undefined && "pl-0.5",
            )}
          >
            {title}
          </div>
          {actions ? <div className="-mr-2 flex shrink-0 items-center gap-1">{actions}</div> : null}
        </div>
      </div>

      <div className="pt-2 pb-6">
        {eyebrow ? <p className="mb-2 label-caps text-text-2">{eyebrow}</p> : null}
        <h1
          className={cn(
            "font-display display-tight text-balance text-text",
            size === "lg" ? "text-44" : "text-30",
          )}
        >
          {title}
        </h1>
        <div ref={sentinel} aria-hidden className="h-px" />
        {description ? <p className="mt-2 max-w-prose text-15 text-text-2">{description}</p> : null}
        {children ? <div className="mt-5">{children}</div> : null}
      </div>
    </header>
  );
}
