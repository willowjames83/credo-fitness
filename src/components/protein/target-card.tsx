"use client";

import { useState } from "react";
import Link from "next/link";
import { ListRow, Sheet, buttonStyles } from "@/components/ui";
import {
  currentBodyMassKg,
  currentProteinTargetG,
  formatMass,
  proteinGramsPerKg,
  proteinTargetSource,
  type UserData,
} from "@/domain";
import { GOAL_PHRASE } from "@/components/you/labels";

const LB_PER_KG = 2.20462;

/** "2.2 g per kg" or "1 g per lb", for the user's units. */
export function perBodyweightLabel(gPerKg: number, unit: "lb" | "kg"): string {
  if (unit === "kg") return `${gPerKg} g per kg`;
  const perLb = Math.round((gPerKg / LB_PER_KG) * 10) / 10;
  return `${perLb} g per lb`;
}

/**
 * The target as one row ("Target 150 g a day"); the row opens a sheet with how it was worked out
 * and the way to change it.
 */
export function ProteinTargetRow({ data, now }: { data: UserData; now: number }) {
  const [open, setOpen] = useState(false);
  const target = currentProteinTargetG(data, now);
  const source = proteinTargetSource(data.preferences);
  const unit = data.profile?.units.mass ?? "lb";
  const massKg = currentBodyMassKg(data, now);
  const goal = data.profile?.goal ?? "general_fitness";
  const gPerKg = proteinGramsPerKg(goal);

  return (
    <>
      <ListRow
        onClick={() => setOpen(true)}
        title="Target"
        chevron
        aria-haspopup="dialog"
        trailing={
          <span className="text-15 text-text">
            <span className="font-mono tabular-nums" data-testid="protein-target">
              {target > 0 ? target : "—"}
            </span>{" "}
            <span className="text-text-2">g a day</span>
          </span>
        }
      />
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Your target"
        footer={
          <Link href="/app/you/targets" className={buttonStyles({ variant: "primary", block: true, size: "lg" })}>
            Change target
          </Link>
        }
      >
        <p className="flex items-baseline gap-2">
          <span className="font-mono text-44 leading-none font-medium tracking-[-0.03em] text-text tabular-nums">
            {target > 0 ? target : "—"}
          </span>
          <span className="text-15 text-text-2">g a day</span>
        </p>
        <p className="mt-4 text-15 text-text-2">
          {source === "manual" ? (
            <>
              You set this target yourself. The suggestion for your bodyweight and goal is in
              Targets.
            </>
          ) : massKg > 0 ? (
            <>
              {perBodyweightLabel(gPerKg, unit)} of bodyweight for {GOAL_PHRASE[goal]}, at{" "}
              {formatMass(massKg, unit)}, rounded to 5 g. It follows your weight as you log it.
            </>
          ) : (
            <>Add your weight in your profile and Credo works out a target from it.</>
          )}
        </p>
      </Sheet>
    </>
  );
}
