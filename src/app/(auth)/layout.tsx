import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/app/credo-mark";

export const metadata: Metadata = {
  title: { default: "Account", template: "%s · Credo" },
  robots: { index: false },
};

/** Sign-in and sign-up: a calm single column, no app chrome. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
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
        {children}
      </main>
    </div>
  );
}
