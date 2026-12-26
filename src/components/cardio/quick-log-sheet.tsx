"use client";

import { useState } from "react";
import { Button, Sheet, toast } from "@/components/ui";
import { create } from "@/data/repo";
import { useNow } from "@/lib/app-hooks";
import type { CardioProtocol, CardioSession } from "@/domain/types";
import { DurationAndDay, useQuickLog } from "./quick-log-fields";
import type { SessionDraft } from "./session-sheet";
import { useOpenKey } from "./use-open-key";

/** The three ways to log cardio: what it was, in the lifter's words. */
export const QUICK_CARDIO: ReadonlyArray<{ protocol: CardioProtocol; label: string; line: string }> = [
  { protocol: "zone2", label: "Zone 2", line: "Easy, can still talk" },
  { protocol: "intervals", label: "HIIT", line: "Hard intervals" },
  { protocol: "free", label: "Other", line: "Anything else" },
];

const PRESETS = [15, 20, 30, 45, 60] as const;

/**
 * Log cardio in two taps: how long (a preset or a number) and save. It counts as finishing now,
 * or at the same time yesterday. The activity, distance, heart rate and power are one tap away in
 * the full form ("More details"), prefilled with what is here.
 */
export function QuickLogSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  protocol: CardioProtocol;
  onMoreDetails: (draft: SessionDraft) => void;
}) {
  return <QuickLogForm key={useOpenKey(props.open)} {...props} />;
}

function QuickLogForm({
  open,
  onOpenChange,
  protocol,
  onMoreDetails,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  protocol: CardioProtocol;
  onMoreDetails: (draft: SessionDraft) => void;
}) {
  const now = useNow();
  const kind = QUICK_CARDIO.find((q) => q.protocol === protocol) ?? QUICK_CARDIO[0]!;
  const log = useQuickLog(now);
  const { minutes, startedAt, durationS } = log;
  const [saving, setSaving] = useState(false);
  const draft = (): SessionDraft => ({ type: "other", protocol, startedAt, durationS });

  const save = async () => {
    if (!log.check()) return;
    setSaving(true);
    try {
      const saved: CardioSession | undefined = await create("cardioSessions", {
        type: "other",
        protocol,
        startedAt,
        durationS,
        distanceM: null,
        avgHr: null,
        maxHr: null,
        avgWatts: null,
        rpe: null,
        zoneSeconds: null,
        calories: null,
        source: "manual",
      });
      if (saved) {
        onOpenChange(false);
        toast({ title: `${kind.label} · ${minutes} min logged`, type: "success" });
      }
    } catch {
      toast({ title: "Could not save the session", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={kind.label === "Other" ? "Other cardio" : kind.label}
      footer={
        <div className="flex flex-col gap-1">
          <Button variant="ember" size="lg" block loading={saving} onClick={save}>
            Save
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onMoreDetails(draft());
            }}
          >
            More details
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        <DurationAndDay log={log} presets={PRESETS} onEnter={() => void save()} />
      </div>
    </Sheet>
  );
}
