import type { ReactNode } from "react";
import { Container } from "./section";

/** Shared frame for /privacy and /terms: draft banner, title, readable column. */
export function LegalPage({
  title,
  updated,
  intro,
  children,
}: {
  title: string;
  updated: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <Container className="pt-10 pb-24 md:pt-16 md:pb-32">
      <article className="mx-auto max-w-[40rem]">
        <div
          role="note"
          className="rounded-card border border-warning/40 bg-warning-tint px-4 py-3 text-15 text-text"
        >
          <span className="font-semibold">Draft, pending legal review.</span> This page describes
          how Credo works today in plain language. It has not yet been reviewed by a lawyer and may
          change before it is final.
        </div>
        <h1 className="mt-10 font-display display-tight text-44 text-text md:text-72">{title}</h1>
        <p className="mt-4 text-13 text-text-3">Last updated {updated}</p>
        <div className="mt-8 text-17 text-text-2 text-pretty">{intro}</div>
        <div
          className={[
            "mt-12 text-15 leading-[1.7] text-text-2",
            "[&_h2]:mt-12 [&_h2]:font-display [&_h2]:text-30 [&_h2]:leading-[1.15] [&_h2]:text-text",
            "[&_p]:mt-4 [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_li::marker]:text-text-3",
            "[&_strong]:font-semibold [&_strong]:text-text",
            "[&_a]:text-text [&_a]:underline [&_a]:decoration-border-strong [&_a]:underline-offset-[3px]",
          ].join(" ")}
        >
          {children}
        </div>
      </article>
    </Container>
  );
}
