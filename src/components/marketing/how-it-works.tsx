import { Share, SquarePlus, WifiOff } from "lucide-react";
import { Container, Section, SectionIntro } from "./section";

const STEPS = [
  {
    title: "Answer a few questions",
    body: "Experience, goal, equipment, days per week. About two minutes, and no account needed.",
  },
  {
    title: "Get your plan",
    body: "An adaptive strength plan with warm-ups and cardio built in, or pick one from the library.",
  },
  {
    title: "Log as you train",
    body: "Recommended weights, last session inline, rest timer, wake lock. It works offline in the gym.",
  },
  {
    title: "Watch your score move",
    body: "Every pillar is recomputed from your log, so the score always reflects what you actually did.",
  },
  {
    title: "Bring in a coach",
    body: "Ask the AI coach about your own data, or connect Claude via MCP to read and update your training.",
  },
];

export function HowItWorks() {
  return (
    <Section id="how-it-works" labelledBy="how-title">
      <Container>
        <SectionIntro
          id="how-title"
          eyebrow="How it works"
          title="From first question to first set in minutes."
        />
        <ol className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 md:mt-20 lg:grid-cols-5">
          {STEPS.map((step, i) => (
            <li key={step.title} className="mk-reveal border-t border-text pt-5">
              <span className="font-mono text-13 text-text-3">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-6 text-17 font-semibold text-text">{step.title}</h3>
              <p className="mt-2 text-15 text-text-2 text-pretty">{step.body}</p>
            </li>
          ))}
        </ol>

        <div className="mk-reveal mt-20 grid gap-8 rounded-card border border-border bg-surface p-6 sm:p-8 md:grid-cols-[1.2fr_1fr] md:items-center md:gap-12 lg:p-10">
          <div>
            <h3 className="font-display display-tight text-30 text-text">
              No app store. Just add it to your home screen.
            </h3>
            <p className="mt-3 text-15 text-text-2 text-pretty">
              Credo is a web app. Open it in your browser and install it: it opens full screen,
              keeps working with no signal, and updates itself. Your training is stored on your
              device first; an account adds sync across devices.
            </p>
          </div>
          <ul className="grid gap-4 text-15 text-text">
            <li className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2">
                <Share aria-hidden className="size-5" />
              </span>
              <span>
                <span className="font-semibold">iPhone and iPad:</span> tap Share, then Add to Home
                Screen
              </span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2">
                <SquarePlus aria-hidden className="size-5" />
              </span>
              <span>
                <span className="font-semibold">Android and desktop:</span> choose Install app
              </span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2">
                <WifiOff aria-hidden className="size-5" />
              </span>
              <span>Opens and logs with no connection</span>
            </li>
          </ul>
        </div>
      </Container>
    </Section>
  );
}
