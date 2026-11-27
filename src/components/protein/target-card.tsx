"use client";

import { Card, SectionHeader, buttonStyles } from "@/components/ui";
import Link from "next/link";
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

/** How the protein target was derived, and where to change it. */
export function ProteinTargetCard({ data, now }: { data: UserData; now: number }) {
  const target = currentProteinTargetG(data, now);
  const source = proteinTargetSource(data.preferences);
  const unit = data.profile?.units.mass ?? "lb";
  const massKg = currentBodyMassKg(data, now);
  const goal = data.profile?.goal ?? "general_fitness";
  const gPerKg = proteinGramsPerKg(goal);

  return (
    <section aria-labelledby="target-heading" className="flex flex-col">
      <SectionHeader title={<span id="target-heading">Your target</span>} />
      <Card padding="lg" className="flex flex-col gap-4">
        <div className="flex items-baseline gap-2">
          <span
            className="font-mono text-44 leading-none font-medium tracking-[-0.03em] text-text tabular-nums"
            data-testid="protein-target"
          >
            {target > 0 ? target : "—"}
          </span>
          <span className="text-15 text-text-2">g a day</span>
        </div>
        <p className="text-15 text-text-2">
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
        <Link
          href="/app/you/targets"
          className={buttonStyles({ variant: "secondary", block: true })}
        >
          Change target
        </Link>
      </Card>
    </section>
  );
}
