"use client";

import { useState } from "react";
import { Chip, ChipGroup, TextField } from "@/components/ui";
import { addDays } from "@/domain";

const MAX_MIN = 600;

/** How long and which day, for logging something already done: it finished now, or at this time yesterday. */
export function useQuickLog(now: number) {
  const [minutes, setMinutes] = useState<number | null>(null);
  const [day, setDay] = useState<"today" | "yesterday">("today");
  const [tried, setTried] = useState(false);
  const valid = minutes != null && minutes >= 1 && minutes <= MAX_MIN;
  const durationS = (minutes ?? 0) * 60;
  return {
    minutes,
    setMinutes,
    day,
    setDay,
    durationS,
    startedAt: (day === "today" ? now : addDays(now, -1)) - durationS * 1000,
    error: tried && !valid ? (minutes != null && minutes > MAX_MIN ? `Up to ${MAX_MIN} minutes` : "How many minutes?") : undefined,
    /** True when it can be saved; otherwise the error shows. */
    check() {
      setTried(true);
      return valid;
    },
  };
}

export function DurationAndDay({
  log: { minutes, setMinutes, day, setDay, error },
  presets,
  onEnter,
}: {
  log: ReturnType<typeof useQuickLog>;
  presets: readonly number[];
  onEnter: () => void;
}) {
  return (
    <>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-15 font-medium text-text">How long?</legend>
        <ChipGroup
          label="Quick picks"
          value={minutes != null && presets.includes(minutes) ? String(minutes) : null}
          onValueChange={(v) => v && setMinutes(Number(v))}
        >
          {presets.map((m) => (
            <Chip key={m} value={String(m)}>
              <span className="font-mono">{m}</span> min
            </Chip>
          ))}
        </ChipGroup>
        <TextField
          label="Minutes"
          hideLabel
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_MIN}
          placeholder="Or type minutes"
          value={minutes ?? ""}
          onChange={(e) => setMinutes(e.target.value === "" ? null : Math.round(Number(e.target.value)))}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter();
          }}
          trailing={<span className="text-15 text-text-2">min</span>}
          error={error}
          inputClassName="font-mono text-17"
        />
      </fieldset>
      <fieldset className="flex flex-col">
        <legend className="mb-3 text-15 font-medium text-text">When?</legend>
        <ChipGroup label="When" value={day} onValueChange={(v) => v && setDay(v as "today" | "yesterday")}>
          <Chip value="today">Today</Chip>
          <Chip value="yesterday">Yesterday</Chip>
        </ChipGroup>
      </fieldset>
    </>
  );
}
