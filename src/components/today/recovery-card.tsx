import type { MuscleRegion, RegionRecovery, Timestamp } from "@/domain";
import { cn } from "@/lib/cn";

const REGION_LABEL: Record<MuscleRegion, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  legs: "Legs",
  core: "Core",
};

const STATUS = {
  fresh: { label: "Ready", dot: "bg-success", ink: "text-success-ink" },
  recovering: { label: "Recovering", dot: "bg-warning", ink: "text-warning-ink" },
  fatigued: { label: "Fatigued", dot: "bg-danger", ink: "text-danger-ink" },
} as const;

function readyIn(readyAt: Timestamp | null, now: Timestamp): string | null {
  if (!readyAt || readyAt <= now) return null;
  const h = Math.ceil((readyAt - now) / 3_600_000);
  // Long volume-scaled estimates read as false precision; the status says enough.
  if (h > 72) return null;
  return h >= 24 ? `${Math.round(h / 24)} d` : `${h} h`;
}

/** Six regions, one line each: status dot, name, and when it will be ready. */
export function RecoveryCard({ recovery, now }: { recovery: RegionRecovery[]; now: Timestamp }) {
  const trained = recovery.some((r) => r.lastTrainedAt != null);
  return (
    <section aria-labelledby="recovery-heading">
      <h2 id="recovery-heading" className="mb-3 label-caps text-text-2">
        Muscle recovery
      </h2>
      {!trained ? (
        <p className="rounded-card border border-dashed border-border px-4 py-5 text-15 text-text-2">
          After your first workout, Credo shows which muscles are ready and which need another day.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-6 rounded-card border border-border bg-surface px-4 py-1">
          {recovery.map((r) => {
            const s = STATUS[r.status];
            const wait = readyIn(r.readyAt, now);
            return (
              <li
                key={r.region}
                className="flex min-h-12 items-center gap-2.5 border-b border-border last:border-b-0 [&:nth-last-child(2)]:border-b-0"
              >
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", s.dot)} />
                <span className="min-w-0 flex-1 truncate text-15 text-text">
                  {REGION_LABEL[r.region]}
                </span>
                <span
                  className={cn("shrink-0 text-13", r.status === "fresh" ? "text-text-3" : s.ink)}
                >
                  {r.status === "fresh" ? (
                    s.label
                  ) : wait ? (
                    <span className="font-mono">{wait}</span>
                  ) : (
                    s.label
                  )}
                  <span className="sr-only">
                    {r.status === "fresh" ? "" : ` until ready (${s.label})`}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
