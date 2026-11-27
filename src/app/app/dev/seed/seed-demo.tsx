"use client";

import { useEffect, useState } from "react";
import { seedDemoData } from "@/data/dev-seed";

export function SeedDemo() {
  const [status, setStatus] = useState<"seeding" | "done" | "error">("seeding");

  useEffect(() => {
    let cancelled = false;
    seedDemoData()
      .then(() => {
        if (cancelled) return;
        setStatus("done");
        const next = new URLSearchParams(window.location.search).get("next") ?? "/app";
        window.location.replace(next.startsWith("/app") ? next : "/app");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="p-6 text-15 text-text-2" data-seed-status={status}>
      {status === "error" ? "Could not seed demo data." : "Seeding demo data…"}
    </main>
  );
}
