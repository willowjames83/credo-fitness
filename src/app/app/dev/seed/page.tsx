import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeedDemo } from "./seed-demo";

export const metadata: Metadata = { title: "Seed demo data", robots: { index: false } };

/** Development-only: replaces local data with the demo user, then opens Today. */
export default function DevSeedPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SeedDemo />;
}
