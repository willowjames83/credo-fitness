import { SectionHeader } from "@/components/ui/section-header";
import type { MuscleRegion, RegionRecovery } from "@/domain";
import { cn } from "@/lib/cn";

const REGION_LABEL: Record<MuscleRegion, string> = {
  legs: "Legs",
  back: "Back",
  chest: "Chest",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
};

const STATUS: Record<RegionRecovery["status"], { label: string; bar: string; text: string }> = {
  fresh: { label: "Ready", bar: "bg-success", text: "text-success-ink" },
  recovering: { label: "Recovering", bar: "bg-warning", text: "text-warning-ink" },
  fatigued: { label: "Fatigued", bar: "bg-danger", text: "text-danger-ink" },
};

function readyIn(readyAt: number | null, now: number): string | null {
  if (!readyAt || readyAt <= now) return null;
  const h = Math.ceil((readyAt - now) / 3_600_000);
  return h >= 24 ? `${Math.round(h / 24)} d` : `${h} h`;
}

/** Six regions, each with readiness and how long until it's fresh. */
export function RecoverySummary({ recovery, now }: { recovery: RegionRecovery[]; now: number }) {
  const untrained = recovery.every((r) => r.lastTrainedAt === null);
  return (
    <section aria-label="Muscle recovery">
      <SectionHeader title="Recovery" />
      {untrained ? (
        <p className="rounded-card border border-dashed border-border px-4 py-5 text-15 text-text-2">
          Log a session and Credo tracks how recovered each muscle group is.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-card border border-border bg-surface p-4">
          {recovery.map((r) => {
            const s = STATUS[r.status];
            const wait = readyIn(r.readyAt, now);
            return (
              <li key={r.region} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-15 font-medium text-text">{REGION_LABEL[r.region]}</span>
                  <span className={cn("text-13", r.status === "fresh" ? "text-text-2" : s.text)}>
                    {wait ? <span className="font-mono">{wait}</span> : s.label}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${REGION_LABEL[r.region]}: ${s.label}${wait ? `, fresh in ${wait}` : ""}`}>
                  <div className={cn("h-full rounded-full", s.bar)} style={{ width: `${Math.max(6, 100 - r.fatigue)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
