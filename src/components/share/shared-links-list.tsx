"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Eye, Link2Off } from "lucide-react";
import { useBillingStatus } from "@/components/billing";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { fetchSharedLinks, revokeSharedLink, type SharedLink } from "./api";

type State =
  | { status: "loading" }
  | { status: "ready"; links: SharedLink[] }
  | { status: "signed_out" }
  | { status: "error" };

/**
 * The signed-in user's live share links with copy and revoke. Self-contained (fetches its own
 * data); renders a short note when signed out. Meant for the You section:
 *
 *   <SharedLinksList />
 */
export function SharedLinksList({ className }: { className?: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [revoking, setRevoking] = useState<SharedLink | null>(null);

  const load = useCallback(async () => {
    const r = await fetchSharedLinks();
    if (r.ok) setState({ status: "ready", links: r.shares });
    else
      setState(r.code === 401 || r.code === 503 ? { status: "signed_out" } : { status: "error" });
  }, []);

  // Ask the server only when someone is signed in (a signed-out request is a console 401).
  const billing = useBillingStatus();
  const signedIn = billing.status ? billing.status.signedIn : billing.loading ? null : false;

  useEffect(() => {
    if (signedIn !== true) return;
    let live = true;
    void fetchSharedLinks().then((r) => {
      if (!live) return;
      if (r.ok) setState({ status: "ready", links: r.shares });
      else
        setState(r.code === 401 || r.code === 503 ? { status: "signed_out" } : { status: "error" });
    });
    return () => {
      live = false;
    };
  }, [signedIn]);

  if (signedIn === false || state.status === "signed_out") {
    return (
      <p className={cn("text-15 text-text-2", className)}>
        Sign in to create and manage public links.
      </p>
    );
  }
  if (state.status === "loading")
    return <Skeleton className={cn("h-20 rounded-card", className)} />;
  if (state.status === "error") {
    return (
      <div className={cn("flex items-center gap-3", className)}>
        <p className="text-15 text-text-2">Couldn&rsquo;t load your links.</p>
        <Button size="sm" variant="secondary" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  }
  if (state.links.length === 0) {
    return (
      <p className={cn("text-15 text-text-2", className)}>
        No shared links. Share a workout or a program to create one; you can revoke it here any
        time.
      </p>
    );
  }

  return (
    <>
      <ul
        className={cn(
          "divide-y divide-border rounded-card border border-border bg-surface",
          className,
        )}
        aria-label="Shared links"
      >
        {state.links.map((l) => (
          <li key={l.code} className="flex items-center gap-2 py-2 pr-2 pl-4">
            <div className="min-w-0 flex-1 py-1">
              <p className="truncate text-15 text-text">{l.title}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-13 text-text-3">
                <span className="capitalize">{l.kind}</span>
                <span aria-hidden>·</span>
                {new Date(l.createdAt).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                })}
                <span aria-hidden>·</span>
                <Eye aria-hidden className="size-3.5" />
                <span>
                  {l.viewCount} {l.viewCount === 1 ? "view" : "views"}
                </span>
              </p>
            </div>
            <IconButton
              label={`Copy link to ${l.title}`}
              icon={<Copy />}
              onClick={() =>
                void navigator.clipboard
                  .writeText(l.url)
                  .then(() => toast({ title: "Link copied", type: "success", timeout: 2000 }))
                  .catch(() => toast({ title: l.url }))
              }
            />
            <IconButton
              label={`Revoke link to ${l.title}`}
              icon={<Link2Off />}
              onClick={() => setRevoking(l)}
            />
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => !o && setRevoking(null)}
        title="Revoke this link?"
        description="Anyone who opens it will see a not-found page. People who already copied the program keep their copy."
        confirmLabel="Revoke"
        destructive
        onConfirm={async () => {
          if (!revoking) return;
          const ok = await revokeSharedLink(revoking.code);
          if (!ok) {
            toast({ title: "Couldn't revoke the link", type: "error" });
            return;
          }
          setState((s) =>
            s.status === "ready"
              ? { ...s, links: s.links.filter((x) => x.code !== revoking.code) }
              : s,
          );
          setRevoking(null);
        }}
      />
    </>
  );
}
