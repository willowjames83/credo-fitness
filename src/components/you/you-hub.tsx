"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  CalendarRange,
  Cloud,
  Database,
  Plug,
  Ruler,
  Scale,
  Target,
  UserRound,
  Warehouse,
} from "lucide-react";
import { ListGroup, ListRow, PageHeader, SectionHeader, Skeleton } from "@/components/ui";
import { PlanRow } from "@/components/billing/plan-row";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { currentProteinTargetG } from "@/domain";
import { BrowserOnly } from "@/components/app/browser-only";
import { InstallPrompt } from "@/components/app/install-prompt";
import { GOAL_LABEL } from "./labels";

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
  const activeGym =
    data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId) ??
    data.gymProfiles[0];
  const activeProgram = data.programs.find((p) => p.id === data.programState?.activeProgramId);
  const units = profile ? `${profile.units.mass} · ${profile.units.distance}` : undefined;
  const protein = currentProteinTargetG(data, now);

  return (
    <>
      <PageHeader title={profile?.name?.trim() || "You"} />

      <Group title="Personal">
        <ListRow
          href="/app/you/profile"
          leading={<UserRound />}
          title="Profile"
          trailing={profile ? <Value>{GOAL_LABEL[profile.goal]}</Value> : undefined}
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
          href="/app/train/programs"
          leading={<CalendarRange />}
          title="Training plan"
          trailing={activeProgram ? <Value>{activeProgram.name}</Value> : undefined}
        />
        <ListRow
          href="/app/you/gyms"
          leading={<Warehouse />}
          title="Gyms and equipment"
          trailing={activeGym ? <Value>{activeGym.name}</Value> : undefined}
        />
        <ListRow
          href="/app/you/targets"
          leading={<Target />}
          title="Targets"
          trailing={protein ? <Value>{protein} g protein</Value> : undefined}
        />
        <ListRow href="/app/progress/body" leading={<Scale />} title="Body metrics" />
      </Group>

      <Group title="Account">
        <ListRow href="/app/you/account" leading={<Cloud />} title="Account and sync" />
        <PlanRow />
        <ListRow href="/app/you/connections" leading={<Plug />} title="Connect Claude" />
        <ListRow href="/app/you/data" leading={<Database />} title="Data" />
      </Group>

      <footer className="mt-8 mb-2 flex flex-wrap items-center justify-center gap-x-1 text-13 text-text-3">
        <span className="px-2 font-mono tabular-nums">Credo v{version}</span>
        <FooterLink href="/blog">Blog</FooterLink>
        <FooterLink href="/privacy">Privacy</FooterLink>
        <FooterLink href="/terms">Terms</FooterLink>
      </footer>
    </>
  );
}

/** A current value at the right of a row, truncated so the title keeps its room. */
function Value({ children }: { children: ReactNode }) {
  return <span className="max-w-[9rem] truncate">{children}</span>;
}

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center rounded-control px-2 underline-offset-4 hover:text-text hover:underline"
    >
      {children}
    </Link>
  );
}
