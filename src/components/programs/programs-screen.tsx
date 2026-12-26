"use client";

import { coachHref } from "@/components/coach";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, RefreshCw, Sparkles, Wand2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeader } from "@/components/ui/section-header";
import { toast } from "@/components/ui/toast";
import { Screen } from "@/components/app/screen";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { blockLine } from "@/lib/programming";
import { programPhoto } from "@/lib/movement-photos";
import { PhotoHeader } from "@/components/exercises/movement-photo";
import { newId, now, put } from "@/data/repo";
import { PROGRAM_TEMPLATES, isLive, nextSession, type Program } from "@/domain";
import { BuildPlanSheet } from "./build-plan-sheet";
import {
  GOAL_LABEL,
  LEVEL_LABEL,
  SOURCE_LABEL,
  activeProgramOf,
  isPlanStale,
  refreshPlan,
} from "./program-store";
import { ProBadge, UpgradePrompt, planHref } from "@/components/billing/pro-gate";
import { useProgramLimit } from "@/components/billing/program-limit";
import { useCan } from "@/components/billing/use-entitlement";
import { useFeatures } from "@/lib/features";

/** `/app/train/programs`: "Which program am I on? Change it." Active program, build, yours, library. */
export function ProgramsScreen() {
  const { data, loading } = useUserData();
  const router = useRouter();
  const [building, setBuilding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const active = activeProgramOf(data);
  // The active program has its own card; the list holds the others.
  const others = data.programs.filter((p) => isLive(p) && p.id !== active?.id).sort((a, b) => b.updatedAt - a.updatedAt);
  const t = useNow();
  const next = active ? nextSession(data, Math.floor(t / 60_000) * 60_000) : null;
  // The block position from the log (the same "Week 2 of 6" as the Train hub); `next.week` counts
  // program cycles for accessory rotation and is not what a lifter means by "week".
  const block = next ? blockLine(next.deload) : null;
  const photo = active ? programPhoto(active, data.customExercises) : null;
  const adaptive = useCan("adaptive_plans");
  const aiPlans = useCan("ai_plans");
  const { ai } = useFeatures();
  const limit = useProgramLimit();

  async function newCustom() {
    if (!limit.guard()) return;
    const t = now();
    const id = newId();
    const p = await put("programs", {
      id,
      name: "My program",
      summary: "A plan you built yourself.",
      source: "custom",
      libraryId: null,
      goal: data.profile?.goal ?? "general_fitness",
      difficulty: data.profile?.experience ?? "beginner",
      daysPerWeek: 1,
      days: [{ id: `${id}:d1`, label: "Day 1", focus: [], exercises: [] }],
      progression: "double",
      blockWeeks: 4,
      createdAt: t,
      updatedAt: t,
      deletedAt: null,
    });
    router.push(`/app/train/programs/${encodeURIComponent(p.id)}?edit=1`);
  }

  const activeHeading = active ? (
    <>
      <div className="flex items-center gap-2">
        <Badge tone="ember">Active</Badge>
        <span className="label-caps text-text-3">{SOURCE_LABEL[active.source]}</span>
      </div>
      <Link
        href={`/app/train/programs/${encodeURIComponent(active.id)}`}
        className="group mt-3 flex items-center gap-2"
      >
        <h2 className="font-display display-tight text-30 text-text">{active.name}</h2>
        <ChevronRight
          aria-hidden
          className="size-5 text-text-3 transition-transform group-active:translate-x-0.5"
        />
      </Link>
      {next ? (
        <p className="mt-1 text-15 text-text-2" data-testid="active-program-position">
          {block ? `${block.title} · ` : ""}next: {next.day.label} (day {next.dayIndex + 1} of {active.days.length})
        </p>
      ) : null}
    </>
  ) : null;

  return (
    <Screen>
      <PageHeader
        title="Programs"
        back="/app/train"
        actions={<IconButton label="New custom program" icon={<Plus />} onClick={newCustom} />}
      />
      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-40 w-full rounded-card" />
          <Skeleton className="h-15 w-full" />
          <Skeleton className="h-15 w-full" />
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {active ? (
            <section
              aria-label="Active program"
              className="overflow-hidden rounded-card border border-border bg-surface p-4"
            >
              {photo ? (
                <PhotoHeader photo={photo} className="-mx-4 -mt-4 h-60 last:-mb-4">
                  {activeHeading}
                </PhotoHeader>
              ) : (
                activeHeading
              )}
              {isPlanStale(active, data) && !adaptive ? (
                <UpgradePrompt
                  feature="adaptive_plans"
                  variant="inline"
                  description="Your favourites changed. Rebuilding an adaptive plan around them is part of Pro; your plan keeps working as it is."
                  className="mt-4"
                />
              ) : isPlanStale(active, data) ? (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-control bg-surface-2 px-3 py-2.5">
                  <p className="text-13 text-text-2">
                    Your favourites or preferences changed.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<RefreshCw />}
                    loading={refreshing}
                    onClick={async () => {
                      setRefreshing(true);
                      await refreshPlan(active, data);
                      setRefreshing(false);
                      toast({ title: "Plan refreshed", type: "success" });
                    }}
                  >
                    Refresh plan
                  </Button>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="rounded-card border border-dashed border-border-strong/45 px-5 py-6">
              <h2 className="font-display display-tight text-30 text-text">Pick your plan</h2>
              <p className="mt-1 text-15 text-text-2">Build one from your schedule, or start from the library.</p>
            </section>
          )}

          <div className="flex flex-col gap-1">
            {adaptive ? (
              <Button variant="ember" size="lg" block leadingIcon={<Wand2 />} onClick={() => setBuilding(true)}>
                Build my plan
              </Button>
            ) : (
              <Button variant="secondary" size="lg" block leadingIcon={<Wand2 />} href={planHref({ feature: "adaptive_plans" })}>
                Build my plan <ProBadge feature="adaptive_plans" />
              </Button>
            )}
            <div className="flex flex-wrap justify-center gap-x-1">
              {ai ? (
                <Link
                  href={aiPlans ? coachHref({ intent: "plan" }) : planHref({ feature: "ai_plans" })}
                  className="flex min-h-11 items-center gap-1.5 rounded-control px-3 text-13 font-semibold text-text-2 hover:text-text active:bg-surface-2"
                >
                  <Sparkles aria-hidden className="size-4" />
                  Generate with AI {aiPlans ? null : <ProBadge feature="ai_plans" />}
                </Link>
              ) : null}
              <button
                type="button"
                onClick={newCustom}
                className="flex min-h-11 items-center gap-1.5 rounded-control px-3 text-13 font-semibold text-text-2 hover:text-text active:bg-surface-2"
              >
                <Plus aria-hidden className="size-4" />
                Custom
              </button>
            </div>
            {!adaptive ? (
              <p className="text-center text-13 text-text-2">Free keeps up to {limit.limit} programs from the library or your own.</p>
            ) : null}
          </div>

          {!limit.canAdd ? (
            <UpgradePrompt
              feature="unlimited_programs"
              variant="inline"
              description={`Free keeps ${limit.limit} programs. Delete one to add another, or go Pro for unlimited.`}
            />
          ) : null}
          {others.length > 0 ? (
            <section aria-labelledby="mine">
              <SectionHeader title={<span id="mine">Your programs</span>} />
              <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
                {others.map((p) => (
                  <ProgramRow key={p.id} program={p} />
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="library">
            <SectionHeader title={<span id="library">Library</span>} />
            <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
              {PROGRAM_TEMPLATES.map((t) => (
                <li key={t.id}>
                  <Link href={`/app/train/programs/${t.id}`} className="flex min-h-15 items-center gap-3 px-4 py-2.5 active:bg-surface-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-15 font-medium text-text">{t.name}</span>
                      <span className="text-13 text-text-2">
                        {t.daysPerWeek} days · {LEVEL_LABEL[t.difficulty]} · {GOAL_LABEL[t.goal]}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      <BuildPlanSheet open={building} onOpenChange={setBuilding} />
    </Screen>
  );
}

function ProgramRow({ program }: { program: Program }) {
  return (
    <li>
      <Link
        href={`/app/train/programs/${encodeURIComponent(program.id)}`}
        className="flex min-h-15 items-center gap-3 px-4 py-3 active:bg-surface-2"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2">
            <span className="truncate text-15 font-medium text-text">{program.name}</span>
          </span>
          <span className="text-13 text-text-2">
            {SOURCE_LABEL[program.source]} · {program.days.length}{" "}
            {program.days.length === 1 ? "day" : "days"} a week
          </span>
        </span>
        <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
      </Link>
    </li>
  );
}
