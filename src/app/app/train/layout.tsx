import { Suspense } from "react";
import { TrainHeader } from "./train-header";

/**
 * Train section: the shared "Train" header with the Strength · Cardio · Stability switch above the
 * three hub pages. Sub-pages (session, programs, exercises) render their own headers.
 * The header reads the pathname, so it sits in its own Suspense boundary (it resolves at
 * prerender time on the static hub routes; dynamic sub-routes never show it).
 */
export default function TrainLayout({ children }: LayoutProps<"/app/train">) {
  return (
    <>
      <Suspense fallback={null}>
        <TrainHeader />
      </Suspense>
      {children}
    </>
  );
}
