import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/app/credo-mark";
import { ConsentScreen } from "@/components/connections/consent-screen";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Connect to Credo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * OAuth authorization endpoint for MCP clients (advertised in
 * `/.well-known/oauth-authorization-server`): the user signs in and approves or denies.
 * A calm single column like sign-in, outside the app shell (no onboarding gate).
 */
export default function Page() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="mx-auto flex w-full max-w-[440px] items-center px-gutter pt-safe">
        <div className="flex h-16 items-center">
          <Link href="/" className="-ml-2 rounded-control px-2 py-1" aria-label="Credo home">
            <Wordmark />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-gutter pb-safe">
        <Suspense
          fallback={
            <div className="flex flex-col gap-4 pt-6" aria-busy>
              <Skeleton className="h-12 w-3/4 rounded-control" />
              <Skeleton className="h-40 rounded-card" />
            </div>
          }
        >
          <ConsentScreen />
        </Suspense>
      </main>
    </div>
  );
}
