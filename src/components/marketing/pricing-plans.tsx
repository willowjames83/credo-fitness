"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/cn";

type Interval = "month" | "year" | "lifetime";

const PRO: Record<Interval, { price: string; unit: string; note: string; cta: string }> = {
  month: {
    price: "$19.99",
    unit: "/ month",
    note: "Billed monthly. Cancel anytime.",
    cta: "Get Pro monthly",
  },
  year: {
    price: "$149.99",
    unit: "/ year",
    note: "$12.50 a month, billed yearly. Save 37%.",
    cta: "Get Pro yearly",
  },
  lifetime: {
    price: "$299.99",
    unit: "once",
    note: "One payment, no renewals.",
    cta: "Get Pro lifetime",
  },
};

const FREE_FEATURES = [
  "Workout logging, with the rest timer and steppers",
  "Two programs",
  "Strength Score",
  "Basic charts",
  "Protein tracking",
  "Works offline, data on your device",
];

const PRO_FEATURES = [
  "Adaptive and AI-generated programming",
  "The full Credo Score and all four pillar scores",
  "Warm-ups generated from each session",
  "Guided Zone 2 and Norwegian 4×4",
  "The Credo Ten benchmarks",
  "Advanced analytics",
  "AI coach grounded in your data",
  "Unlimited programs",
  "Connect Claude via MCP",
];

function FeatureList({ items, strong }: { items: string[]; strong?: boolean }) {
  return (
    <ul className="space-y-3">
      {items.map((f) => (
        <li key={f} className="flex gap-3 text-15 text-text">
          <Check
            aria-hidden
            className={cn("mt-[3px] size-4 shrink-0", strong ? "text-text" : "text-text-3")}
          />
          {f}
        </li>
      ))}
    </ul>
  );
}

/** Free and Pro cards with the monthly / yearly / lifetime toggle. */
export function PricingPlans() {
  const [interval, setInterval] = useState<Interval>("year");
  const pro = PRO[interval];

  return (
    <div>
      <div className="flex justify-center">
        <SegmentedControl<Interval>
          label="Billing period"
          value={interval}
          onValueChange={setInterval}
          className="w-full max-w-sm"
          options={[
            { value: "month", label: "Monthly" },
            { value: "year", label: "Yearly" },
            { value: "lifetime", label: "Lifetime" },
          ]}
        />
      </div>

      <div className="mx-auto mt-10 grid max-w-[60rem] gap-4 md:grid-cols-2 md:gap-6">
        <article
          aria-labelledby="plan-free"
          className="flex flex-col rounded-sheet border border-border bg-surface p-6 sm:p-8"
        >
          <h3 id="plan-free" className="text-17 font-semibold text-text">
            Free
          </h3>
          <p className="mt-1 text-15 text-text-2">Everything you need to train and log.</p>
          <p className="mt-8 flex items-baseline gap-2">
            <span className="font-display display-tight text-72 text-text">$0</span>
            <span className="text-15 text-text-2">forever</span>
          </p>
          <p className="mt-2 min-h-[22px] text-13 text-text-3">
            No card, no account needed to start.
          </p>
          <Button href="/app" variant="secondary" size="lg" block className="mt-8">
            Start free
          </Button>
          <div className="mt-8 border-t border-border pt-8">
            <FeatureList items={FREE_FEATURES} />
          </div>
        </article>

        <article
          aria-labelledby="plan-pro"
          className="flex flex-col rounded-sheet border border-text/80 bg-surface p-6 shadow-float sm:p-8"
        >
          <div className="flex items-center justify-between">
            <h3 id="plan-pro" className="text-17 font-semibold text-text">
              Pro
            </h3>
            <span className="label-caps text-text-3">The full system</span>
          </div>
          <p className="mt-1 text-15 text-text-2">Every pillar, every score, every protocol.</p>
          <p className="mt-8 flex items-baseline gap-2" aria-live="polite">
            <span className="font-display display-tight text-72 text-text">{pro.price}</span>
            <span className="text-15 text-text-2">{pro.unit}</span>
          </p>
          <p className="mt-2 min-h-[22px] text-13 text-text-3">{pro.note}</p>
          <Button
            href={`/app/you/plan?interval=${interval}`}
            variant="ember"
            size="lg"
            block
            className="mt-8"
          >
            {pro.cta}
          </Button>
          <div className="mt-8 border-t border-border pt-8">
            <p className="mb-4 text-15 text-text-2">Everything in Free, plus</p>
            <FeatureList items={PRO_FEATURES} strong />
          </div>
        </article>
      </div>
    </div>
  );
}
