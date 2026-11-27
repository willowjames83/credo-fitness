import type { Metadata } from "next";
import { CredoMark } from "@/components/app/credo-mark";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Offline",
  robots: { index: false, follow: false },
};

/**
 * Served by the service worker when a page can't be loaded and has no cached copy (for example a
 * screen that hasn't been opened on this device yet). Precached at install.
 */
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-gutter pt-safe pb-safe text-center">
      <CredoMark size={40} />
      <h1 className="mt-8 font-display display-tight text-44 text-text">You&apos;re offline</h1>
      <p className="mt-4 max-w-sm text-17 text-text-2 text-pretty">
        This page hasn&apos;t been saved on this device yet. Everything you&apos;ve logged is safe,
        and the screens you&apos;ve opened before still work.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button href="/app" variant="primary" size="lg">
          Open Today
        </Button>
      </div>
    </main>
  );
}
