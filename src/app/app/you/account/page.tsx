import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { PageHeader } from "@/components/ui/page-header";
import { AccountScreen } from "./account-screen";

export const metadata: Metadata = { title: "Account" };

export default function Page() {
  return (
    <Screen>
      <PageHeader title="Account" back="/app/you" backLabel="You" size="md" />
      <AccountScreen />
    </Screen>
  );
}
