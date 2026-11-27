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
import { newId, now, put } from "@/data/repo";
import { PROGRAM_TEMPLATES, isLive, nextSession, weeklyVolume, type Program } from "@/domain";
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

/** `/app/train/programs`: the active program, the user's programs and the library. */
export function ProgramsScreen() {
  const { data, loading } = useUserData();
  const router = useRouter();
  const [building, setBuilding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const active = activeProgramOf(data);
  const mine = data.programs.filter((p) => isLive(p)).sort((a, b) => b.updatedAt - a.updatedAt);
  const next = active ? nextSession(data, 0) : null;
  const adaptive = useCan("adaptive_plans");
  const aiPlans = useCan("ai_plans");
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
        <div className="flex flex-col gap-10">
          {active ? (
            <section
              aria-label="Active program"
              className="rounded-card border border-border bg-surface p-5"
            >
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
                <p className="mt-1 text-15 text-text-2">
                  Week <span className="font-mono text-text">{next.week}</span> · next:{" "}
                  {next.day.label} (day {next.dayIndex + 1} of {active.days.length})
                  {next.isDeload ? " · deload week" : ""}
                </p>
              ) : null}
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
                    Your favourites or preferences changed since this plan was built.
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
              <p className="mt-2 text-15 text-text-2">
                Build an adaptive plan from your schedule and equipment, or start from one of the
                library programs below.
              </p>
            </section>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            {adaptive ? (
              <Button
                variant="ember"
                size="lg"
                leadingIcon={<Wand2 />}
                onClick={() => setBuilding(true)}
              >
                Build my plan
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="lg"
                leadingIcon={<Wand2 />}
                href={planHref({ feature: "adaptive_plans" })}
              >
                Build my plan <ProBadge feature="adaptive_plans" />
              </Button>
            )}
            <Button
              variant="secondary"
              size="lg"
              leadingIcon={<Sparkles />}
              href={aiPlans ? coachHref({ intent: "plan" }) : planHref({ feature: "ai_plans" })}
            >
              Generate with AI {aiPlans ? null : <ProBadge feature="ai_plans" />}
            </Button>
            {!adaptive ? (
              <p className="pt-1 text-13 text-text-2 sm:col-span-2">
                Adaptive and AI plans are part of Pro. On Free, keep up to {limit.limit} programs
                from the library or your own.
              </p>
            ) : null}
          </div>

          <section aria-labelledby="mine">
            <SectionHeader
              title={<span id="mine">Your programs</span>}
              action={
                <Button variant="ghost" size="sm" leadingIcon={<Plus />} onClick={newCustom}>
                  Custom
                </Button>
              }
            />
            {!limit.canAdd ? (
              <UpgradePrompt
                feature="unlimited_programs"
                variant="inline"
                description={`Free keeps ${limit.limit} programs. Delete one to add another, or go Pro for unlimited.`}
                className="mb-3"
              />
            ) : null}
            {mine.length === 0 ? (
              <p className="rounded-card border border-dashed border-border px-4 py-5 text-15 text-text-2">
                Programs you build, generate or copy from the library appear here.
              </p>
            ) : (
              <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
                {mine.map((p) => (
                  <ProgramRow key={p.id} program={p} active={p.id === active?.id} />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="library">
            <SectionHeader
              title={<span id="library">Library</span>}
              description="Proven templates. Using one makes your own copy to adjust."
            />
            <ul className="grid gap-3 md:grid-cols-2">
              {PROGRAM_TEMPLATES.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/app/train/programs/${t.id}`}
                    className="flex h-full flex-col rounded-card border border-border bg-surface p-4 active:bg-surface-2"
                  >
                    <span className="label-caps text-text-3">
                      {t.daysPerWeek} days · {LEVEL_LABEL[t.difficulty]} · {GOAL_LABEL[t.goal]}
                    </span>
                    <span className="mt-1.5 text-17 font-semibold text-text">{t.name}</span>
                    <span className="mt-1 line-clamp-3 text-13 text-text-2">{t.summary}</span>
                    <span className="mt-auto pt-3 text-13 text-text-3">
                      <span className="font-mono text-text-2">{Math.round(weeklyVolume(t).hardSets)}</span> hard sets a week
                      {t.blockWeeks > 0 ? ` · ${t.blockWeeks} weeks, then a deload` : ""}
                      {t.days.some((d) => d.exercises.some((e) => e.supersetGroup)) ? " · supersets" : ""}
                    </span>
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

function ProgramRow({ program, active }: { program: Program; active: boolean }) {
  return (
    <li>
      <Link
        href={`/app/train/programs/${encodeURIComponent(program.id)}`}
        className="flex min-h-15 items-center gap-3 px-4 py-3 active:bg-surface-2"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2">
            <span className="truncate text-15 font-medium text-text">{program.name}</span>
            {active ? <Badge tone="ember">Active</Badge> : null}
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
