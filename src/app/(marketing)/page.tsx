import type { Metadata } from "next";
import { Hero } from "@/components/marketing/hero";
import { Pricing } from "@/components/marketing/pricing";
import { Proof } from "@/components/marketing/proof";

export const metadata: Metadata = {
  title: { absolute: "Credo — Train for the body you want today, and need at 80" },
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <Hero />
      <Proof />
      <Pricing />
    </>
  );
}
