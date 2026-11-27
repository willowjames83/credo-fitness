import { PricingPlans } from "./pricing-plans";
import { Container, Section, SectionIntro } from "./section";

export function Pricing() {
  return (
    <Section id="pricing" tone="muted" labelledBy="pricing-title">
      <Container>
        <SectionIntro
          id="pricing-title"
          align="center"
          eyebrow="Pricing"
          title="Start free. Go Pro for the full system."
          lead="Logging is free for good. Pro adds the programming, the scores and the coach."
        />
        <div className="mk-reveal mt-12 md:mt-16">
          <PricingPlans />
        </div>
        <p className="mx-auto mt-10 max-w-xl text-center text-13 text-text-3">
          Prices in US dollars. Payments are handled by Stripe; manage or cancel any time from the
          app. Your logged data stays yours on either plan.
        </p>
      </Container>
    </Section>
  );
}
