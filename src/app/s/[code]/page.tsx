import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";
import { Wordmark } from "@/components/app/credo-mark";
import { PublicProgram, PublicWorkout, StartFreeCard } from "@/components/share/public-share";
import { CountOnce } from "@/components/growth/count-once";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { getFeatures } from "@/server/env";
import { getPublicShare, isLikelyBot, recordView, type PublicShare } from "@/server/share/store";

/**
 * Public share page: a workout summary or a program, server-rendered from its snapshot.
 * No login. Never indexed. Revoked or unknown codes are a not-found page.
 */

const loadShare = cache(async (code: string): Promise<PublicShare | null> => {
  if (!getFeatures().accounts) return null;
  try {
    return await getPublicShare(code);
  } catch (error) {
    console.error("[credo] share lookup failed", error);
    return null;
  }
});

export async function generateMetadata({ params }: PageProps<"/s/[code]">): Promise<Metadata> {
  const { code } = await params;
  const share = await loadShare(code);
  const robots = { index: false, follow: false };
  if (!share) return { title: "Not found", robots };
  const s = share.snapshot;
  const title = s.kind === "workout" ? `${s.name} · a Credo workout` : `${s.name} · a Credo program`;
  const description =
    s.kind === "workout"
      ? `${s.exercises.length} exercises, ${s.sets} sets${s.prCount ? `, ${s.prCount} personal ${s.prCount === 1 ? "record" : "records"}` : ""}. Logged with Credo.`
      : s.summary || `A ${s.days.length}-day training program built with Credo.`;
  return {
    title: { absolute: title },
    description,
    robots,
    openGraph: { title, description, type: "article", url: `/s/${code}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

async function countView(code: string) {
  try {
    if (!isLikelyBot(await headers())) await recordView(code);
  } catch {
    // A view that isn't counted is not worth failing the page for.
  }
}

async function ShareContent({ params }: { params: PageProps<"/s/[code]">["params"] }) {
  const { code } = await params;
  const share = await loadShare(code);
  if (!share) notFound();
  await countView(code);
  return (
    <>
      {share.snapshot.kind === "workout" ? (
        <PublicWorkout snapshot={share.snapshot} />
      ) : (
        <PublicProgram code={share.code} snapshot={share.snapshot} />
      )}
      <StartFreeCard />
    </>
  );
}

export default function SharePage({ params }: PageProps<"/s/[code]">) {
  return (
    <div className="min-h-dvh bg-bg px-safe text-text">
      <CountOnce event="landing_viewed" />
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-10 px-gutter pt-[calc(var(--safe-top)+20px)] pb-[calc(var(--safe-bottom)+48px)]">
        <nav className="flex h-12 items-center justify-between" aria-label="Credo">
          <Link href="/" className="rounded-control" aria-label="Credo home">
            <Wordmark />
          </Link>
          <Button href="/app" variant="secondary" size="sm">
            Start free
          </Button>
        </nav>
        <main className="flex flex-col gap-12">
          <Suspense
            fallback={
              <div className="flex flex-col gap-4" aria-busy aria-label="Loading">
                <Skeleton className="h-4 w-40 rounded-control" />
                <Skeleton className="h-12 w-3/4 rounded-control" />
                <Skeleton className="h-40 rounded-card" />
              </div>
            }
          >
            <ShareContent params={params} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
