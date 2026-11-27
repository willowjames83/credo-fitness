"use client";

import type { ReactNode } from "react";
import {
  BookOpen,
  CalendarRange,
  Cloud,
  Database,
  Dumbbell,
  FileText,
  Plug,
  Ruler,
  Scale,
  Shield,
  Target,
  UserRound,
  Warehouse,
} from "lucide-react";
import { ListGroup, ListRow, PageHeader, SectionHeader, Skeleton } from "@/components/ui";
import { PlanRow } from "@/components/billing/plan-row";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { currentProteinTargetG, totalStats } from "@/domain";
import { BrowserOnly } from "@/components/app/browser-only";
import { InstallPrompt } from "@/components/app/install-prompt";
import { GOAL_LABEL } from "./labels";

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

/**
 * Rows mounted by other features inside the hub's first group: "Install Credo" (PWA), which
 * renders only where the browser can install the app and it is not installed yet.
 */
export function YouHubExtras(): ReactNode {
  return <InstallPrompt variant="row" />;
}

export function YouHub({ version }: { version: string }) {
  return (
    <BrowserOnly fallback={<HubSkeleton />}>
      <Hub version={version} />
    </BrowserOnly>
  );
}

function HubSkeleton() {
  return (
    <div className="flex flex-col gap-4 pt-16" aria-busy="true">
      <Skeleton className="h-11 w-48 rounded-control" />
      <Skeleton className="h-5 w-64 rounded-control" />
      <Skeleton className="h-56 rounded-card" />
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <SectionHeader title={title} />
      <ListGroup>{children}</ListGroup>
    </section>
  );
}

function Hub({ version }: { version: string }) {
  const { data, loading } = useUserData();
  const now = useNow();
  if (loading) return <HubSkeleton />;

  const profile = data.profile;
  const stats = totalStats(data, now);
  const since = profile?.onboardedAt ?? profile?.createdAt ?? null;
  const sessions = stats.workouts + stats.cardioSessions + stats.mobilitySessions;
  const activeGym =
    data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId) ??
    data.gymProfiles[0];
  const units = profile ? `${profile.units.mass} · ${profile.units.distance}` : undefined;

  const summary = [
    since ? `Member since ${monthYear.format(since)}` : null,
    sessions === 0
      ? "No sessions yet"
      : `${sessions} ${sessions === 1 ? "session" : "sessions"} logged`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageHeader title={profile?.name?.trim() || "You"} eyebrow="You" description={summary} />

      <Group title="Personal">
        <ListRow
          href="/app/you/profile"
          leading={<UserRound />}
          title="Profile"
          description={
            profile
              ? `${GOAL_LABEL[profile.goal]} · ${profile.experience[0]!.toUpperCase()}${profile.experience.slice(1)}`
              : undefined
          }
        />
        <ListRow
          href="/app/you/units"
          leading={<Ruler />}
          title="Units and appearance"
          trailing={units}
        />
        <YouHubExtras />
      </Group>

      <Group title="Training">
        <ListRow
          href="/app/you/gyms"
          leading={<Warehouse />}
          title="Gyms and equipment"
          trailing={
            activeGym ? <span className="max-w-[9rem] truncate">{activeGym.name}</span> : undefined
          }
        />
        <ListRow
          href="/app/you/targets"
          leading={<Target />}
          title="Targets"
          description={`Protein ${currentProteinTargetG(data, now) || "—"} g · Zone 2 ${data.preferences?.zone2TargetMinPerWeek ?? 150} min a week`}
        />
        <ListRow
          href="/app/train/programs"
          leading={<CalendarRange />}
          title="Training plan"
          description="Programs, days and session length"
        />
        <ListRow
          href="/app/progress/body"
          leading={<Scale />}
          title="Body metrics"
          description="Weight, waist, resting heart rate"
        />
      </Group>

      <Group title="Account">
        <ListRow href="/app/you/account" leading={<Cloud />} title="Account and sync" />
        <PlanRow />
        <ListRow
          href="/app/you/connections"
          leading={<Plug />}
          title="Connect Claude"
          description="Use your Credo data from Claude"
        />
        <ListRow
          href="/app/you/data"
          leading={<Database />}
          title="Data"
          description="Export, import, delete"
        />
      </Group>

      <Group title="About">
        <ListRow
          leading={<Dumbbell />}
          title="Credo"
          trailing={<span className="font-mono text-13 tabular-nums">v{version}</span>}
        />
        <ListRow href="/blog" leading={<BookOpen />} title="Blog" />
        <ListRow href="/privacy" leading={<Shield />} title="Privacy" />
        <ListRow href="/terms" leading={<FileText />} title="Terms" />
      </Group>
      <p className="mt-6 mb-2 text-center text-13 text-text-3">
        Your data lives on this device first.
      </p>
    </>
  );
}
