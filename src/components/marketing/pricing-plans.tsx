"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/cn";
import { FREE_INCLUDES, PRO_INCLUDES, PRO_PRICING, type BillingInterval } from "@/lib/entitlements";

type Interval = BillingInterval;

// Prices and feature lists are shared with the in-app plan page (src/lib/entitlements.ts).
const PRO = PRO_PRICING;
const FREE_FEATURES = FREE_INCLUDES;
const PRO_FEATURES = PRO_INCLUDES;

const SHORT_LIST = 5;

function FeatureList({
  items,
  strong,
  all,
}: {
  items: readonly string[];
  strong?: boolean;
  all: boolean;
}) {
  return (
    <ul className="space-y-3">
      {(all ? items : items.slice(0, SHORT_LIST)).map((f) => (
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
  const [all, setAll] = useState(false);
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
          <p className="mt-8 flex items-baseline gap-2">
            <span className="font-display display-tight text-72 text-text">$0</span>
            <span className="text-15 text-text-2">forever</span>
          </p>
          <p className="mt-2 min-h-[22px] text-13 text-text-3">No card, no account</p>
          <Button href="/app" variant="secondary" size="lg" block className="mt-8">
            Start free
          </Button>
          <div className="mt-8 border-t border-border pt-8">
            <FeatureList items={FREE_FEATURES} all={all} />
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
            <FeatureList items={PRO_FEATURES} strong all={all} />
          </div>
        </article>
      </div>
      {all ? null : (
        <div className="mt-6 flex justify-center">
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            See everything
          </Button>
        </div>
      )}
    </div>
  );
}
