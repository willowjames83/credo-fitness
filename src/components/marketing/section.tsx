import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Page-width container used by every marketing section. */
export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("mx-auto w-full max-w-[1200px] px-gutter md:px-8", className)}>
      {children}
    </div>
  );
}

/** A landing section with consistent vertical rhythm. */
export function Section({
  id,
  className,
  children,
  tone = "bg",
  labelledBy,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
  tone?: "bg" | "muted";
  labelledBy?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "py-20 md:py-32",
        tone === "muted" && "border-y border-border bg-surface-2/60",
        className,
      )}
    >
      {children}
    </section>
  );
}

/** Eyebrow + serif headline + optional lead. */
export function SectionIntro({
  id,
  eyebrow,
  title,
  lead,
  align = "left",
  className,
}: {
  id: string;
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn("mk-reveal max-w-2xl", align === "center" && "mx-auto text-center", className)}
    >
      <p className="label-caps text-text-3">{eyebrow}</p>
      <h2 id={id} className="mt-4 font-display display-tight text-44 text-text text-balance">
        {title}
      </h2>
      {lead ? <p className="mt-5 text-17 text-text-2 text-pretty">{lead}</p> : null}
    </div>
  );
}
