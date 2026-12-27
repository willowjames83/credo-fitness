"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { PhotoHeader } from "@/components/exercises/movement-photo";
import type { MovementPhoto } from "@/lib/movement-photos";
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
  /** A movement photo behind the eyebrow and title. */
  photo?: MovementPhoto | null;
  /** What tapping the photo opens, named in its corner. */
  photoLink?: { href: string; label: string };
  className?: string;
}

/** Height of the compact bar (h-13), excluding the safe-area inset. */
const BAR_PX = 52;

/**
 * Screen header: a large Instrument Serif title, with a slim bar that stays stuck to the top of
 * the screen and shows a compact title once the large one has scrolled under it. Holds the back
 * button and actions.
 *
 * The bar and the title block are siblings (not one wrapper), so the bar's sticky range is the
 * whole screen rather than the header. Screens without a back button or actions get an overlay
 * bar that takes no space until it appears, so collapsing never shifts the page.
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
  photo,
  photoLink,
  className,
}: PageHeaderProps) {
  const router = useRouter();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const el = titleRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const safeTop =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-top")) || 0;
    // Collapsed once the large title is fully under the bar.
    const io = new IntersectionObserver(
      ([entry]) =>
        setCollapsed(
          entry ? !entry.isIntersecting && entry.boundingClientRect.top < BAR_PX : false,
        ),
      { rootMargin: `-${Math.round(BAR_PX + safeTop)}px 0px 0px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const hasBar = back !== undefined || actions !== undefined;

  const bar = (
    <div
      className={cn(
        "-mx-gutter px-gutter pt-safe transition-[background-color,border-color,opacity] duration-200 lg:-mx-8 lg:px-8",
        "border-b border-transparent",
        collapsed && "border-border bg-bg/88 backdrop-blur-xl backdrop-saturate-150",
        !hasBar && "absolute inset-x-0 top-0",
        !hasBar && !collapsed && "pointer-events-none opacity-0",
      )}
    >
      <div className="flex h-13 items-center gap-1">
        {back !== undefined ? (
          <IconButton
            label={backLabel}
            icon={<ChevronLeft />}
            className="-ml-2.5"
            {...(back === true ? { onClick: () => router.back() } : { href: back })}
          />
        ) : null}
        <div
          aria-hidden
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
  );

  const heading = (
    <>
      {eyebrow ? <p className="mb-2 label-caps text-text-2">{eyebrow}</p> : null}
      <h1
        ref={titleRef}
        className={cn("font-display display-tight text-balance text-text", size === "lg" ? "text-44" : "text-30")}
      >
        {title}
      </h1>
    </>
  );

  return (
    <>
      {hasBar ? (
        <div data-page-bar className="sticky top-0 z-(--z-sticky)">
          {bar}
        </div>
      ) : (
        // Zero-height sticky anchor: the bar overlays the content and never changes the layout.
        <div data-page-bar className="sticky top-0 z-(--z-sticky) -mx-gutter h-0 lg:-mx-8">
          <div className="relative mx-gutter lg:mx-8">{bar}</div>
        </div>
      )}
      <header
        className={cn(
          hasBar ? "pt-2" : "pt-[calc(16px+var(--safe-top))] lg:pt-14",
          "pb-6",
          className,
        )}
      >
        {photo ? (
          <PhotoHeader photo={photo} link={photoLink} className="-mx-gutter h-64 sm:mx-0 sm:h-80 sm:rounded-card">
            {heading}
          </PhotoHeader>
        ) : (
          heading
        )}
        {description ? <p className="mt-2 max-w-prose text-15 text-text-2">{description}</p> : null}
        {children ? <div className="mt-5">{children}</div> : null}
      </header>
    </>
  );
}
