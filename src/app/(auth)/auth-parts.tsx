import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

/** Pieces the auth pages share: the title block, the error line and the loading form. */

const focusOnMount = (el: HTMLElement | null) => el?.focus();

export function AuthPage({
  title,
  lead,
  outcome = false,
  children,
}: {
  title: string;
  lead?: ReactNode;
  /** The answer to a form that was here a moment ago: focus the title, so it is read out. */
  outcome?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col pt-6 pb-8 sm:pt-12">
      <h1
        tabIndex={outcome ? -1 : undefined}
        ref={outcome ? focusOnMount : undefined}
        className="font-display display-tight text-44 text-text text-balance outline-none"
      >
        {title}
      </h1>
      {lead ? <p className="mt-3 max-w-[34ch] text-17 text-text-2">{lead}</p> : null}
      {children}
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex gap-2.5 rounded-control bg-danger-tint px-3.5 py-3 text-15 text-danger-ink animate-rise"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0" />
      <p>{children}</p>
    </div>
  );
}

export function FormSkeleton({ fields }: { fields: number }) {
  return (
    <div className="mt-8 flex flex-col gap-4" aria-hidden>
      {Array.from({ length: fields }, (_, i) => (
        <Skeleton key={i} className="h-[74px] rounded-control" />
      ))}
      <Skeleton className="mt-2 h-13 rounded-control" />
    </div>
  );
}
