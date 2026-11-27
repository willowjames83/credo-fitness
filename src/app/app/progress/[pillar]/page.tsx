import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BrowserOnly } from "@/components/app/browser-only";
import { PillarDetail } from "@/components/progress/pillar-detail";
import { PILLAR_META, PILLAR_ORDER, isPillar } from "@/components/progress/pillar-meta";
import { ScreenSkeleton } from "@/components/progress/screen-skeleton";

export function generateStaticParams() {
  return PILLAR_ORDER.map((pillar) => ({ pillar }));
}

export async function generateMetadata({
  params,
}: PageProps<"/app/progress/[pillar]">): Promise<Metadata> {
  const { pillar } = await params;
  return { title: isPillar(pillar) ? PILLAR_META[pillar].name : "Not found" };
}

export default function Page({ params }: PageProps<"/app/progress/[pillar]">) {
  return (
    <Suspense fallback={<ScreenSkeleton variant="detail" />}>
      <Pillar params={params} />
    </Suspense>
  );
}

async function Pillar({ params }: { params: PageProps<"/app/progress/[pillar]">["params"] }) {
  const { pillar } = await params;
  if (!isPillar(pillar)) notFound();
  return (
    <BrowserOnly fallback={<ScreenSkeleton variant="detail" />}>
      <PillarDetail pillar={pillar} />
    </BrowserOnly>
  );
}
