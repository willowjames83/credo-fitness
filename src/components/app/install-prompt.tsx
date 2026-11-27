"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  className?: string;
}

/**
 * "Install Credo" for the You screen.
 *
 * - Chromium (Android, desktop): an Install button that opens the browser's own prompt.
 * - iPhone and iPad: Safari has no install API, so it shows the Share → Add to Home Screen steps.
 * - Already installed, or a browser that can't install: renders nothing.
 */
export function InstallPrompt({ className }: InstallPromptProps) {
  const platform = useSyncExternalStore<Platform | null>(noop, detectPlatform, () => null);
  const { deferred, installed } = useSyncExternalStore(
    subscribeInstall,
    getInstallState,
    getServerInstallState,
  );
  const [busy, setBusy] = useState(false);

  if (platform === null || platform === "standalone" || installed) return null;
  if (platform !== "ios" && !deferred) return null;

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
        <ol className="mt-4 space-y-3 text-15 text-text">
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
      ) : (
        <Button
          className="mt-4"
          variant="secondary"
          leadingIcon={<Download />}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await promptInstall();
            } finally {
              setBusy(false);
            }
          }}
        >
          Install app
        </Button>
      )}
    </section>
  );
}
