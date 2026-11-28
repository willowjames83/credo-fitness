import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KitchenSink } from "./kitchen-sink";

export const metadata: Metadata = { title: "UI kitchen sink", robots: { index: false } };

/** Development-only catalogue of every primitive and chart. Not available in production. */
export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <KitchenSink />;
}
