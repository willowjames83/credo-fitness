import Link from "next/link";
import { CredoMark, Wordmark } from "@/components/app/credo-mark";
import { Button } from "@/components/ui/button";

/** Unknown or revoked share link. */
export default function ShareNotFound() {
  return (
    <div className="min-h-dvh bg-bg px-safe text-text">
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-16 px-gutter pt-[calc(var(--safe-top)+20px)] pb-12">
        <nav className="flex h-12 items-center" aria-label="Credo">
          <Link href="/" className="rounded-control" aria-label="Credo home">
            <Wordmark />
          </Link>
        </nav>
        <main className="flex flex-col items-start gap-5">
          <CredoMark size={44} />
          <h1 className="font-display display-tight text-44 text-balance">This link isn&rsquo;t available</h1>
          <p className="max-w-prose text-17 text-text-2">
            It may have been turned off by the person who shared it, or the address is incomplete. Check the link, or ask
            them to share it again.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button href="/app" variant="primary" size="lg">
              Start free with Credo
            </Button>
            <Button href="/" variant="secondary" size="lg">
              What is Credo?
            </Button>
          </div>
        </main>
      </div>
    </div>
  );
}
