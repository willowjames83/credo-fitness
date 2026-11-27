import Link from "next/link";
import { Wordmark } from "@/components/app/credo-mark";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Four pillars", href: "/#pillars" },
      { label: "The Credo Score", href: "/#score" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Pricing", href: "/#pricing" },
    ],
  },
  {
    title: "Read",
    links: [
      { label: "Blog", href: "/blog" },
      { label: "Strength", href: "/blog?category=strength" },
      { label: "Cardio", href: "/blog?category=cardio" },
      { label: "Protein", href: "/blog?category=nutrition" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Start free", href: "/app" },
      { label: "Sign in", href: "/login" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
    ],
  },
];

const LINK =
  "-mx-1 inline-flex min-h-9 items-center rounded-control px-1 text-15 text-text-2 transition-colors duration-150 hover:text-text";

export function SiteFooter() {
  return (
    <footer className="border-t border-border pb-safe">
      <div className="mx-auto max-w-[1200px] px-gutter pt-14 pb-10 md:px-8 md:pt-16">
        <div className="grid gap-12 md:grid-cols-[1.4fr_repeat(3,1fr)] md:gap-8">
          <div className="max-w-xs">
            <Wordmark />
            <p className="mt-4 text-15 text-text-2">
              Strength, cardio, stability and protein. One app, one score, built for the long run.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 md:contents">
            {COLUMNS.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <h2 className="label-caps text-text-3">{col.title}</h2>
                <ul className="mt-4 space-y-1">
                  {col.links.map((link) => (
                    <li key={link.href}>
                      {/* Category links load the page so the blog filter reads them from the URL. */}
                      {link.href.includes("?") ? (
                        <a href={link.href} className={LINK}>
                          {link.label}
                        </a>
                      ) : (
                        <Link href={link.href} className={LINK}>
                          {link.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-border pt-6 text-13 text-text-3 sm:flex-row sm:items-center sm:justify-between">
          <p>© Credo</p>
          <p className="max-w-xl">
            Credo is a training tool, not medical advice. Check with a clinician before starting a
            new exercise programme if you have a health condition.
          </p>
        </div>
      </div>
    </footer>
  );
}
