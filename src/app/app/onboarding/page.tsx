import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

export const metadata: Metadata = { title: "Welcome" };

/** The flow reads the step from the URL and answers from local storage, so it renders in the browser. */
export default function Page() {
  return (
    <BrowserOnly fallback={<div className="min-h-dvh" />}>
      <OnboardingFlow />
    </BrowserOnly>
  );
}
