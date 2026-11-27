import type { Metadata } from "next";
import { FinalCta } from "@/components/marketing/final-cta";
import { Hero } from "@/components/marketing/hero";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { Pillars } from "@/components/marketing/pillars";
import { Pricing } from "@/components/marketing/pricing";
import { Principles } from "@/components/marketing/principles";
import { Problem } from "@/components/marketing/problem";
import { ScoreExplainer } from "@/components/marketing/score-explainer";
import { Vignettes } from "@/components/marketing/vignettes";

export const metadata: Metadata = {
  title: { absolute: "Credo — Train for the body you want today, and need at 80" },
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <Hero />
      <Problem />
      <Pillars />
      <Vignettes />
      <ScoreExplainer />
      <Principles />
      <HowItWorks />
      <Pricing />
      <FinalCta />
    </>
  );
}
