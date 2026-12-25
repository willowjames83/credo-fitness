import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { CountOnce } from "@/components/growth/count-once";
import { SyncRunner } from "@/data/sync";

export const metadata: Metadata = {
  title: { default: "Credo", template: "%s · Credo" },
};

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <AppShell>
      <SyncRunner />
      <CountOnce event="app_opened" />
      {children}
    </AppShell>
  );
}
