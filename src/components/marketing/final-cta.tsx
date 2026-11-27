import { ArrowRight } from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { Button } from "@/components/ui/button";
import { Container, Section } from "./section";

export function FinalCta() {
  return (
    <Section labelledBy="cta-title" className="md:py-40">
      <Container className="mk-reveal flex flex-col items-center text-center">
        <CredoMark size={44} />
        <h2
          id="cta-title"
          className="mt-8 max-w-[18ch] font-display display-tight text-44 text-text text-balance md:text-72"
        >
          Strong, active and metabolically healthy at 80. That&apos;s the game.
        </h2>
        <div className="mt-10">
          <Button href="/app" variant="ember" size="lg" trailingIcon={<ArrowRight />}>
            Start free
          </Button>
        </div>
        <p className="mt-5 text-13 text-text-3">Free plan. No credit card. Nothing to download.</p>
      </Container>
    </Section>
  );
}
