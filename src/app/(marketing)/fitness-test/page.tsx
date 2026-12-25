import type { Metadata } from "next";
import { Explain } from "@/components/marketing/fitness-test/explain";
import { FAQS } from "@/components/marketing/fitness-test/content";
import { FitnessTest } from "@/components/marketing/fitness-test/fitness-test";
import { Container, Section } from "@/components/marketing/section";
import { OG_IMAGE } from "@/lib/blog";

const TITLE = "The longevity fitness test";
const DESCRIPTION =
  "Enter your push-ups, dead hang, plank and pull-ups and see your percentile for your age and sex. Free, no account, worked out in your browser.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/fitness-test" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/fitness-test",
    type: "website",
    siteName: "Credo",
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}

export default function FitnessTestPage() {
  const structured = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        mainEntity: FAQS.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: { "@type": "Answer", text: faq.answer },
        })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Container className="pt-10 pb-16 md:pt-20 md:pb-24">
        <header className="max-w-3xl">
          <h1 className="mk-enter font-display display-tight text-44 text-text text-balance md:text-72">{TITLE}</h1>
          <p className="mt-4 max-w-[34rem] text-17 text-text-2 text-pretty md:mt-6">
            See how you compare with people your age and sex. Free, no account.
          </p>
        </header>
        <div className="mt-10 md:mt-14">
          <FitnessTest />
        </div>
      </Container>
      <Section tone="muted" className="py-16 md:py-24">
        <Container>
          <Explain />
        </Container>
      </Section>
    </>
  );
}
