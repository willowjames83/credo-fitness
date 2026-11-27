"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import {
  getInstallState,
  getServerInstallState,
  promptInstall,
  subscribeInstall,
} from "@/components/pwa/install-store";

type Platform = "standalone" | "ios" | "other";

const noop = () => () => {};

function detectPlatform(): Platform {
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone || window.matchMedia("(display-mode: standalone)").matches)
    return "standalone";
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch support gives it away.
  const iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return iOS ? "ios" : "other";
}

export interface InstallPromptProps {
  /** `card` (default) is a standalone card; `row` is a settings row for a ListGroup (the You hub). */
  variant?: "card" | "row";
  className?: string;
}

/**
 * "Install Credo" for the You screen.
 *
 * - Chromium (Android, desktop): an Install button that opens the browser's own prompt.
 * - iPhone and iPad: Safari has no install API, so it shows the Share → Add to Home Screen steps.
 * - Already installed, or a browser that can't install: renders nothing.
 */
export function InstallPrompt({ className, variant = "card" }: InstallPromptProps) {
  const platform = useSyncExternalStore<Platform | null>(noop, detectPlatform, () => null);
  const { deferred, installed } = useSyncExternalStore(
    subscribeInstall,
    getInstallState,
    getServerInstallState,
  );
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState(false);

  if (platform === null || platform === "standalone" || installed) return null;
  if (platform !== "ios" && !deferred) return null;

  async function install() {
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      setBusy(false);
    }
  }

  if (variant === "row") {
    return (
      <>
        <ListRow
          leading={<Download />}
          title="Install Credo"
          description="Open it from your home screen and log with no signal"
          chevron
          disabled={busy}
          onClick={() => (platform === "ios" ? setSteps(true) : void install())}
          className={className}
        />
        {platform === "ios" ? (
          <Sheet
            open={steps}
            onOpenChange={setSteps}
            title="Install Credo"
            description="Safari adds it to your home screen in two taps."
          >
            <IosSteps />
          </Sheet>
        ) : null}
      </>
    );
  }

  return (
    <section
      aria-labelledby="install-credo"
      className={cn("rounded-card border border-border bg-surface p-4 sm:p-5", className)}
    >
      <h2 id="install-credo" className="text-17 font-semibold text-text">
        Install Credo
      </h2>
      <p className="mt-1 text-15 text-text-2">
        Open it from your home screen, full screen, and keep logging with no signal.
      </p>

      {platform === "ios" ? (
        <IosSteps className="mt-4" />
      ) : (
        <Button
          className="mt-4"
          variant="secondary"
          leadingIcon={<Download />}
          loading={busy}
          onClick={() => void install()}
        >
          Install app
        </Button>
      )}
    </section>
  );
}

function IosSteps({ className }: { className?: string }) {
  return (
    <ol className={cn("space-y-3 text-15 text-text", className)}>
      <li className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface-2">
          <Share aria-hidden className="size-[18px]" />
        </span>
        <span>
          Tap <span className="font-semibold">Share</span> in the browser toolbar
        </span>
      </li>
      <li className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface-2">
          <SquarePlus aria-hidden className="size-[18px]" />
        </span>
        <span>
          Choose <span className="font-semibold">Add to Home Screen</span>
        </span>
      </li>
    </ol>
  );
}
