import { Skeleton } from "@/components/ui/skeleton";

/** Static placeholder shown while a browser-only screen loads its local data. */
export function ScreenSkeleton({ variant = "list" }: { variant?: "today" | "list" | "detail" }) {
  return (
    <div aria-hidden className="pt-[calc(var(--safe-top,0px)+68px)]">
      <Skeleton className="mb-3 h-3 w-32 rounded-full" />
      <Skeleton className="mb-10 h-9 w-56 rounded-control" />
      {variant === "today" ? (
        <div className="flex flex-col items-center gap-8">
          <Skeleton className="size-[236px] rounded-full" />
          <div className="grid w-full grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-36 rounded-card" />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-56 rounded-card" />
          <Skeleton className="h-20 rounded-card" />
          <Skeleton className="h-20 rounded-card" />
        </div>
      )}
    </div>
  );
}
