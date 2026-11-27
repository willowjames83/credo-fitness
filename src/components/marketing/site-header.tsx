import Link from "next/link";
import { Wordmark } from "@/components/app/credo-mark";
import { Button } from "@/components/ui/button";

const NAV = [
  { label: "Pillars", href: "/#pillars" },
  { label: "Score", href: "/#score" },
  { label: "Pricing", href: "/#pricing" },
  { label: "Blog", href: "/blog" },
];

/** Sticky, translucent site header. Server component. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/85 pt-safe backdrop-blur-md backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-gutter md:px-8">
        <Link href="/" aria-label="Credo home" className="-m-1 rounded-control p-1">
          <Wordmark className="[&>span:last-child]:text-[26px]" />
        </Link>

        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-control px-3 py-2 text-15 text-text-2 transition-colors duration-150 hover:text-text"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Link
            href="/login"
            className="hit-area rounded-control px-3 py-2 text-15 text-text-2 transition-colors duration-150 hover:text-text"
          >
            Sign in
          </Link>
          <Button href="/app" size="sm" variant="primary">
            Start free
          </Button>
        </div>
      </div>
    </header>
  );
}
