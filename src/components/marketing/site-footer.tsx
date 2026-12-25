import Link from "next/link";
import { Wordmark } from "@/components/app/credo-mark";

const LINKS = [
  { label: "Fitness test", href: "/fitness-test" },
  { label: "Pricing", href: "/#pricing" },
  { label: "Blog", href: "/blog" },
  { label: "Sign in", href: "/login" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
];

const LINK =
  "inline-flex min-h-11 items-center rounded-control px-1 text-15 text-text-2 transition-colors duration-150 hover:text-text";

export function SiteFooter() {
  return (
    <footer className="border-t border-border pb-safe">
      <div className="mx-auto max-w-[1200px] px-gutter pt-10 pb-10 md:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Wordmark />
          <nav aria-label="Footer">
            <ul className="-mx-1 flex flex-wrap gap-x-4">
              {LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={LINK}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="mt-6 max-w-xl text-13 text-text-3">
          © Credo. A training tool, not medical advice. Check with a clinician before starting a new
          exercise programme if you have a health condition.
        </p>
      </div>
    </footer>
  );
}
