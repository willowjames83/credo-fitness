"use client";

import type { ReactNode } from "react";
import { PageHeader, SectionHeader, Skeleton } from "@/components/ui";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import type { UserData } from "@/domain";
import { BrowserOnly } from "@/components/app/browser-only";

function SettingsSkeleton() {
  return (
    <div className="flex flex-col gap-4 pt-6" aria-busy="true">
      <Skeleton className="h-40 rounded-card" />
      <Skeleton className="h-28 rounded-card" />
    </div>
  );
}

/** Header with a back link to the You hub, then the body once data has loaded (browser only). */
export function SettingsScreen({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: (ctx: { data: UserData; now: number }) => ReactNode;
}) {
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        back="/app/you"
        backLabel="You"
        size="md"
      />
      <BrowserOnly fallback={<SettingsSkeleton />}>
        <Body>{children}</Body>
      </BrowserOnly>
    </>
  );
}

function Body({ children }: { children: (ctx: { data: UserData; now: number }) => ReactNode }) {
  const { data, loading } = useUserData();
  const now = useNow();
  if (loading) return <SettingsSkeleton />;
  return <div className="flex flex-col gap-8 pt-2 pb-4">{children({ data, now })}</div>;
}

/** A titled block of settings with an optional "what this affects" note under it. */
export function SettingsSection({
  title,
  note,
  children,
  id,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section aria-label={title} id={id}>
      <SectionHeader title={title} />
      {children}
      {note ? <p className="mt-2 px-1 text-13 text-pretty text-text-2">{note}</p> : null}
    </section>
  );
}

/** Card wrapper for form controls inside a section. */
export function SettingsCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 rounded-card border border-border bg-surface p-4">
      {children}
    </div>
  );
}
