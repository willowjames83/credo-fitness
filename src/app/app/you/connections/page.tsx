import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { ConnectionsScreen } from "@/components/connections/connections-screen";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Connect Claude" };

export default function Page() {
  return (
    <Screen>
      <PageHeader title="Connect Claude" back="/app/you" backLabel="You" size="md" />
      <ConnectionsScreen />
    </Screen>
  );
}
