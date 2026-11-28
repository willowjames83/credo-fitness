import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "./screen";

/**
 * Scaffold for a route that a feature workstream has not built yet. Replace the page that uses it
 * with the real screen; delete this component once no page imports it.
 */
export function RouteStub({
  title,
  icon,
  summary,
  back,
  header = true,
  size,
}: {
  title: string;
  icon: ReactNode;
  /** What the finished screen will do, one sentence. */
  summary: string;
  back?: string;
  /** False when a parent layout already renders the header (Train hubs). */
  header?: boolean;
  size?: "lg" | "md";
}) {
  return (
    <Screen>
      {header ? <PageHeader title={title} back={back} size={size} /> : null}
      <EmptyState icon={icon} title={title} body={summary} />
    </Screen>
  );
}
