"use client";

import { useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { BlogCategory } from "@/content/blog/types";

type Filter = BlogCategory | "all";

/** Posts the "All" view shows before "Show all" (marketing.css hides the rest). */
const SHOWN = 12;

const EVENT = "credo:blog-filter";

function subscribe(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(EVENT, cb);
  };
}

function readFilter(valid: string[]): Filter {
  const value = new URLSearchParams(window.location.search).get("category");
  return value && valid.includes(value) ? (value as Filter) : "all";
}

export interface BlogFilterOption {
  key: Filter;
  label: string;
  count: number;
  /** Token class for the small marker dot. */
  dot?: string;
}

/**
 * Category filter for /blog. Takes only labels and counts; the posts themselves are server-rendered
 * children carrying `data-category`, hidden by CSS (marketing.css) from the `data-blog-filter`
 * attribute this sets. The choice lives in the URL (`?category=`), so it can be linked and survives
 * reloads; without JS the links still work and show every post.
 */
export function BlogFilter({
  options,
  children,
}: {
  options: BlogFilterOption[];
  children: ReactNode;
}) {
  const valid = options.map((o) => o.key as string);
  const filter = useSyncExternalStore(
    subscribe,
    () => readFilter(valid),
    () => "all" as Filter,
  );
  const active = options.find((o) => o.key === filter) ?? options[0]!;
  // "All" shows the latest posts first; the rest are one tap away (still in the page for links).
  const [more, setMore] = useState(false);

  function select(e: MouseEvent<HTMLAnchorElement>, key: Filter) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    const url = key === "all" ? "/blog" : `/blog?category=${key}`;
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(EVENT));
  }

  return (
    <div data-blog-filter={filter} data-blog-more={more ? "" : undefined}>
      <nav
        aria-label="Filter by category"
        className="-mx-gutter overflow-x-auto px-gutter [scrollbar-width:none] md:mx-0 md:px-0"
      >
        <ul className="flex w-max gap-2">
          {options.map((o) => {
            const selected = o.key === filter;
            return (
              <li key={o.key}>
                <a
                  href={o.key === "all" ? "/blog" : `/blog?category=${o.key}`}
                  onClick={(e) => select(e, o.key)}
                  aria-current={selected ? "true" : undefined}
                  className={cn(
                    "inline-flex h-11 items-center gap-2 rounded-full border px-4 text-15 transition-colors duration-150",
                    selected
                      ? "border-text bg-text text-bg"
                      : "border-border bg-surface text-text-2 hover:border-border-strong/60 hover:text-text",
                  )}
                >
                  {o.dot ? <span aria-hidden className={cn("size-2 rounded-full", o.dot)} /> : null}
                  {o.label}
                  <span
                    className={cn("font-mono text-13", selected ? "text-bg/70" : "text-text-3")}
                  >
                    {o.count}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <p aria-live="polite" className="sr-only">
        Showing {active.count} {active.key === "all" ? "articles" : `${active.label} articles`}
      </p>
      {children}
      {filter === "all" && !more && active.count > SHOWN ? (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => setMore(true)}
            className="inline-flex h-11 items-center rounded-full border border-border bg-surface px-5 text-15 text-text transition-colors duration-150 hover:border-border-strong/60"
          >
            Show all {active.count} articles
          </button>
        </div>
      ) : null}
    </div>
  );
}
