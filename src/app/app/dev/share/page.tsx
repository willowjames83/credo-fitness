import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Screen } from "@/components/app/screen";
import { PageHeader } from "@/components/ui/page-header";
import { SharePreview } from "./share-preview";

export const metadata: Metadata = { title: "Share cards", robots: { index: false } };

/** Development only: every share card, in both colourways and sizes, from the local data. */
export default function DevSharePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Screen>
      <PageHeader title="Share cards" eyebrow="Dev" back="/app" />
      <Suspense fallback={<p className="text-15 text-text-2">Loading…</p>}>
        <SharePreview />
      </Suspense>
    </Screen>
  );
}
