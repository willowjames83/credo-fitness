import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/app/credo-mark";
import { MovementPhoto } from "@/components/exercises/movement-photo";
import { PHOTOS } from "@/lib/movement-photos";

export const metadata: Metadata = {
  title: { default: "Account", template: "%s · Credo" },
  robots: { index: false },
};

/** On a phone the band is a thin slice of the photo: keep it on the face and the dumbbells. */
const BAND = { ...PHOTOS["db-front-squat"], focusY: 12 };

/** Sign-in and sign-up: one form and one photo (a band above it on a phone, beside it on a desktop), no app chrome. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text lg:grid lg:grid-cols-2">
      <header data-theme="dark" className="relative isolate h-48 shrink-0 overflow-hidden bg-bg px-gutter pt-safe text-text lg:sticky lg:top-0 lg:h-dvh lg:px-8">
        <MovementPhoto photo={BAND} eager className="absolute inset-0 -z-10 size-full" />
        <div className="absolute inset-0 -z-10 bg-linear-to-b from-bg/80 to-transparent to-50%" />
        <div className="flex h-16 items-center lg:h-20">
          <Link href="/" className="-ml-2 rounded-control px-2 py-1" aria-label="Credo home">
            <Wordmark />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-gutter pb-safe lg:justify-center">
        {children}
      </main>
    </div>
  );
}
