"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Chip, ChipGroup, EmptyState, PageHeader, TextField } from "@/components/ui";
import { DRILL_KINDS, MOBILITY_DRILLS, MUSCLE_REGIONS } from "@/domain/catalog/mobility";
import { DRILL_KIND_LABEL, REGION_LABEL, doseText } from "./player-state";
import { Disclosure } from "@/components/ui/disclosure";

/** Browse and search every mobility, activation, balance and breathing drill. */
export function DrillLibrary() {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const drills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MOBILITY_DRILLS.filter(
      (d) =>
        (!kind || d.kind === kind) &&
        (!region || d.regions.includes(region as (typeof d.regions)[number])) &&
        (!q || d.name.toLowerCase().includes(q) || d.cues.some((c) => c.toLowerCase().includes(q))),
    );
  }, [query, kind, region]);

  return (
    <Screen>
      <PageHeader
        title="Drill library"
        back="/app/train/stability"
        backLabel="Stability"
        description={`${MOBILITY_DRILLS.length} drills with cues.`}
      />
      <div className="flex flex-col gap-4">
        <TextField
          label="Search drills"
          hideLabel
          placeholder="Search drills"
          leading={<Search />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
        />
        <ChipGroup label="Kind" value={kind} onValueChange={setKind} layout="scroll">
          {DRILL_KINDS.map((k) => (
            <Chip key={k} value={k} tone="stability">
              {DRILL_KIND_LABEL[k]}
            </Chip>
          ))}
        </ChipGroup>
        <ChipGroup label="Region" value={region} onValueChange={setRegion} layout="scroll">
          {MUSCLE_REGIONS.map((r) => (
            <Chip key={r} value={r}>
              {REGION_LABEL[r]}
            </Chip>
          ))}
        </ChipGroup>

        {drills.length === 0 ? (
          <EmptyState title="No drills match" body="Try another word or clear a filter." />
        ) : (
          <ul
            className="overflow-hidden rounded-card border border-border bg-surface"
            data-testid="drill-list"
          >
            {drills.map((d) => {
              const open = openId === d.id;
              return (
                <li key={d.id} className="border-b border-border last:border-b-0">
                  <Disclosure
                    open={open}
                    onOpenChange={(o) => setOpenId(o ? d.id : null)}
                    contentClassName="px-0"
                    title={
                      <>
                        <span className="block">{d.name}</span>
                        <span className="block text-13 font-normal text-text-2">
                          {DRILL_KIND_LABEL[d.kind]} · {d.regions.map((r) => REGION_LABEL[r]).join(", ")}
                        </span>
                      </>
                    }
                    value={doseText({}, d)}
                  >
                    <ol className="flex list-decimal flex-col gap-2 px-4 pb-4 pl-9 text-15 text-text-2 marker:font-mono marker:text-13 marker:text-text-3">
                      {d.cues.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ol>
                  </Disclosure>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Screen>
  );
}
