"use client";

import { useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useOnline } from "@/components/coach/use-coach-data";
import { Button } from "@/components/ui/button";
import { getMeta } from "@/data/db";
import { SYNC_META } from "@/data/sync/engine";
import type { Id } from "@/domain";
import { useFeatures } from "@/lib/features";
import { dismissPrompt, markPromptShown, milestones, promptFor } from "./milestones";
import { onAccountPromptAccepted, onAccountPromptShown } from "./session-events";
import { SESSION_PATH } from "./session-store";

const LEAD = {
  1: "Your first session is on this device only.",
  3: "Your three sessions are on this device only.",
} as const;

/** Nobody has signed in on this device: no session, and its data belongs to no account. */
async function isGuest(): Promise<boolean> {
  const [active, owner] = await Promise.all([getMeta(SYNC_META.active), getMeta(SYNC_META.userId)]);
  return !active && !owner;
}

/**
 * One quiet card on a guest's summary, after the first finished workout and once more after the
 * third: their data is on this device only, an account keeps it. Nothing for anyone signed in,
 * offline, or on a server without accounts.
 */
export function AccountPrompt({
  workoutId,
  finished,
  onDismissed,
}: {
  workoutId: Id;
  /** Finished workouts on this device, this one included. */
  finished: number;
  /** The focused button is about to go: move focus on. */
  onDismissed?: () => void;
}) {
  const { accounts } = useFeatures();
  const online = useOnline();
  const guest = useLiveQuery(isGuest);
  const seen = milestones.useValue();
  const at = accounts && online && guest ? promptFor(finished, workoutId, seen) : null;

  useEffect(() => {
    if (at && markPromptShown(at, workoutId)) onAccountPromptShown();
  }, [at, workoutId]);

  if (!at) return null;
  const back = `${SESSION_PATH}?summary=${encodeURIComponent(workoutId)}`;

  return (
    <section
      aria-labelledby="account-prompt-title"
      data-testid="account-prompt"
      className="mb-4 rounded-card border border-border bg-surface-2 p-4 animate-rise"
    >
      <h2 id="account-prompt-title" className="text-15 font-semibold text-text">
        {LEAD[at]}
      </h2>
      <p className="mt-0.5 text-15 text-text-2">Make a free account to keep {at === 1 ? "it" : "them"}.</p>
      <div className="mt-3 flex items-center gap-1">
        <Button
          variant="secondary"
          href={`/signup?next=${encodeURIComponent(back)}`}
          onClick={onAccountPromptAccepted}
        >
          Create a free account
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            dismissPrompt(at, workoutId);
            onDismissed?.();
          }}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}
