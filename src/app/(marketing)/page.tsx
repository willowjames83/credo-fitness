import type { Metadata } from "next";
import { Hero } from "@/components/marketing/hero";
import { Movements } from "@/components/marketing/movements";
import { Pricing } from "@/components/marketing/pricing";
import { Proof } from "@/components/marketing/proof";

export const metadata: Metadata = {
  title: { absolute: "Credo — Evidence-backed training for longevity" },
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <Hero />
      <Movements />
      <Proof />
      <Pricing />
    </>
  );
}
