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
        />
        <div className="mk-reveal mt-10 md:mt-14">
          <PricingPlans />
        </div>
        <p className="mx-auto mt-10 max-w-xl text-center text-13 text-text-3">
          Prices in US dollars. Payments by Stripe; cancel any time in the app. Your data stays yours
          on either plan.
        </p>
      </Container>
    </Section>
  );
}
