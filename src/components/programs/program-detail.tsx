"use client";

import { ShareButton } from "@/components/share";
import { useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  Copy,
  Ellipsis,
  LayoutList,
  Pencil,
  RefreshCw,
  TextCursorInput,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import { Screen } from "@/components/app/screen";
import { useUserData } from "@/data/hooks";
import { put } from "@/data/repo";
import { emphasisForGoal, favoriteIds, nextSession, weeklyVolume, type Program, type ProgramTemplate, auditContextFor, planChanges } from "@/domain";
import { PlanVolume } from "@/components/volume/plan-volume";
import { VolumeDisclosure } from "./plan-preview";
import { BlockNote } from "@/components/workout/block-note";
import { useNow } from "@/lib/app-hooks";
import { ActionSheet } from "@/components/workout/logger-sheets";
import { ProgramDays } from "./program-days";
import { ProgramEditor } from "./program-editor";
import {
  GOAL_LABEL,
  LEVEL_LABEL,
  SOURCE_LABEL,
  activateProgram,
  activeProgramOf,
  copyTemplate,
  deleteProgram,
  duplicateProgram,
  gymEquipment,
  isPlanStale,
  refreshPlan,
  resolveProgram,
} from "./program-store";
import { UpgradePrompt } from "@/components/billing/pro-gate";
import { useProgramLimit } from "@/components/billing/program-limit";
import { useCan } from "@/components/billing/use-entitlement";

export function ProgramDetailSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4 pt-16">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-8 w-64" />
      <Skeleton className="mt-4 h-60 w-full rounded-card" />
    </div>
  );
}

/** `/app/train/programs/[id]`: a saved program or a library template. `?edit=1` opens the editor. */
export function ProgramDetail() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const search = useSearchParams();
  const { data, loading } = useUserData();
  const resolved = useMemo(() => resolveProgram(id, data), [id, data]);

  if (loading) return <ProgramDetailSkeleton />;
  if (!resolved) {
    return (
      <Screen>
        <PageHeader title="Program" back="/app/train/programs" size="md" />
        <EmptyState
          icon={<LayoutList />}
          title="Program not found"
          body="It may have been deleted."
          action={<Button href="/app/train/programs">All programs</Button>}
        />
      </Screen>
    );
  }
  return (
    <Detail
      program={resolved.program}
      template={resolved.template}
      editing={search.get("edit") === "1" && !resolved.template}
    />
  );
}

function Detail({
  program,
  template,
  editing,
}: {
  program: Program;
  template: ProgramTemplate | null;
  editing: boolean;
}) {
  const { data } = useUserData();
  const router = useRouter();
  const path = `/app/train/programs/${encodeURIComponent(program.id)}`;
  const active = activeProgramOf(data);
  const isActive = !template && active?.id === program.id;
  const now = useNow();
  const minute = Math.floor(now / 60_000) * 60_000;
  const next = useMemo(() => (isActive ? nextSession(data, minute) : null), [isActive, data, minute]);
  const ctx = useMemo(() => auditContextFor(data, minute, gymEquipment(data)), [data, minute]);
  const lifter = { experience: data.profile?.experience ?? "beginner", emphasis: data.preferences?.emphasis ?? emphasisForGoal(data.profile?.goal ?? "general_fitness") } as const;
  const [changes, setChanges] = useState<string | null>(null);
  const favs = useMemo(() => new Set(favoriteIds(data)), [data]);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<"use" | "delete" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(program.name);
  const [busy, setBusy] = useState(false);
  const adaptive = useCan("adaptive_plans");
  const limit = useProgramLimit();

  async function use() {
    if (template && !limit.guard()) return;
    setBusy(true);
    try {
      const target = template ? await copyTemplate(template) : program;
      await activateProgram(target);
      toast({ title: `${target.name} is now your plan`, type: "success" });
      if (template) router.replace(`/app/train/programs/${encodeURIComponent(target.id)}`);
    } finally {
      setBusy(false);
    }
  }

  async function customise() {
    if (!template) return router.replace(`${path}?edit=1`);
    if (!limit.guard()) return;
    const copy = await copyTemplate(template);
    router.replace(`/app/train/programs/${encodeURIComponent(copy.id)}?edit=1`);
  }

  if (editing) {
    return (
      <Screen>
        <PageHeader title="Edit program" back={path} size="md" />
        <ProgramEditor
          initial={program}
          onCancel={() => router.replace(path)}
          onSave={async (p) => {
            await put("programs", p);
            toast({ title: "Program saved", type: "success" });
            router.replace(path);
          }}
        />
      </Screen>
    );
  }

  const stale = isActive && isPlanStale(program, data);
  return (
    <Screen>
      <PageHeader
        title={program.name}
        eyebrow={`${template ? "Library" : SOURCE_LABEL[program.source]} · ${LEVEL_LABEL[program.difficulty]} · ${program.days.length} days a week`}
        description={program.description ?? program.summary}
        back="/app/train/programs"
        size="md"
        actions={
          !template ? (
            <>
              <ShareButton target={{ kind: "program", program }} label="Share program" />
              <IconButton
                label="Program options"
                icon={<Ellipsis />}
                onClick={() => setMenu(true)}
              />
            </>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          {isActive ? (
            <div className="flex flex-wrap items-center gap-2 text-15 text-text-2">
              <Badge tone="ember">Active</Badge>
              {next ? (
                <span>
Next: {next.day.label}
                </span>
              ) : null}
            </div>
          ) : (
            <Button
              variant="ember"
              size="lg"
              block
              loading={busy}
              onClick={() => (active ? setConfirm("use") : void use())}
            >
              Use this program
            </Button>
          )}
          {program.source === "adaptive" && !template && !adaptive ? (
            <UpgradePrompt
              feature="adaptive_plans"
              variant="inline"
              description="Rebuilding an adaptive plan from your favourites is part of Pro. This plan keeps working as it is."
            />
          ) : program.source === "adaptive" && !template ? (
            <div className="flex items-center justify-between gap-3 rounded-card bg-surface-2 px-4 py-3">
              <p className="text-13 text-text-2">
                {stale
                  ? "Your favourites or preferences changed. Refresh to rebuild the plan around them."
                  : "Rebuild this plan from your current favourites and preferences."}
              </p>
              <Button
                variant={stale ? "primary" : "secondary"}
                size="sm"
                leadingIcon={<RefreshCw />}
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  const saved = await refreshPlan(program, data);
                  setBusy(false);
                  const line = saved ? planChanges(program, saved, data.customExercises) : null;
                  setChanges(line);
                  toast({ title: "Plan refreshed", description: line ?? undefined, type: "success" });
                }}
              >
                Refresh plan
              </Button>
            </div>
          ) : null}
          {changes ? (
            <p role="status" className="rounded-card border border-border px-4 py-3 text-13 text-text-2" data-testid="plan-changes">
              <span className="font-semibold text-text">What changed: </span>
              {changes}
            </p>
          ) : null}
          {isActive && next ? <BlockNote status={next.deload} layoff={next.layoff} /> : null}
          {template ? (
            <Button variant="ghost" onClick={customise}>
              Customise a copy
            </Button>
          ) : null}
        </div>

        <dl className="grid grid-cols-3 gap-3 rounded-card border border-border bg-surface p-4 text-15">
          <Info label="Goal" value={GOAL_LABEL[program.goal]} />
          <Info
            label="Block"
            value={program.blockWeeks > 0 ? `${program.blockWeeks} wk + deload` : "No deloads"}
          />
          <Info label="Effort" value="1–2 in reserve" />
        </dl>

        <ProgramDays
          program={program}
          custom={data.customExercises}
          favorites={favs}
          highlightDayIndex={next?.dayIndex ?? null}
          lifter={lifter}
          age={ctx.age}
          sessionMinutes={program.source === "adaptive" ? (data.preferences?.sessionMinutes ?? null) : null}
        />

        <VolumeDisclosure hardSets={weeklyVolume(program, data.customExercises).hardSets}>
          <PlanVolume program={program} ctx={ctx} custom={data.customExercises} />
        </VolumeDisclosure>
        {program.blockWeeks > 0 ? (
          <details className="group text-13 text-text-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-text-2 [&::-webkit-details-marker]:hidden">
              How blocks and deloads work
              <ChevronDown aria-hidden className="size-4 text-text-3 transition-transform group-open:rotate-180" />
            </summary>
            <p>
            Six training weeks at 1–2 reps in reserve, then a deload week (about half the sets at ~90% loads). A light week resets the count, and a deload is skipped when the weeks before it were light — Credo says why whenever it moves one.
            </p>
          </details>
        ) : null}
      </div>

      <ActionSheet
        open={menu}
        onOpenChange={setMenu}
        title={program.name}
        actions={[
          {
            label: "Edit program",
            icon: <Pencil />,
            onSelect: () => router.replace(`${path}?edit=1`),
          },
          {
            label: "Rename",
            icon: <TextCursorInput />,
            onSelect: () => (setName(program.name), setRenaming(true)),
          },
          {
            label: "Duplicate",
            icon: <Copy />,
            onSelect: async () => {
              if (!limit.guard()) return;
              const copy = await duplicateProgram(program);
              toast({ title: "Duplicated", type: "success" });
              router.push(`/app/train/programs/${encodeURIComponent(copy.id)}`);
            },
          },
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            onSelect: () => setConfirm("delete"),
          },
        ]}
      />
      <Sheet
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename"
        footer={
          <Button
            variant="primary"
            size="lg"
            block
            onClick={async () => {
              await put("programs", { ...program, name: name.trim() || program.name });
              setRenaming(false);
            }}
          >
            Save
          </Button>
        }
      >
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Sheet>
      <ConfirmDialog
        open={confirm === "use"}
        onOpenChange={(o) => setConfirm(o ? "use" : null)}
        title={`Switch to ${program.name}?`}
        description={`It replaces ${active?.name ?? "your current plan"} and starts at week 1, day 1. Your logged history stays.`}
        confirmLabel="Switch"
        onConfirm={use}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => setConfirm(o ? "delete" : null)}
        title={`Delete ${program.name}?`}
        description={
          isActive
            ? "It’s your active plan, so you’ll have none until you pick another. Logged workouts stay."
            : "Logged workouts stay in your history."
        }
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          await deleteProgram(program, data);
          router.replace("/app/train/programs");
        }}
      />
    </Screen>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="label-caps text-text-3">{label}</dt>
      <dd className="truncate text-text">{value}</dd>
    </div>
  );
}
