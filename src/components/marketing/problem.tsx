import { Container, Section } from "./section";

export function Problem() {
  return (
    <Section tone="muted" labelledBy="problem-title">
      <Container>
        <div className="mx-auto max-w-[52rem]">
          <h2 id="problem-title" className="mk-reveal label-caps text-text-3">
            The problem
          </h2>
          <p className="mk-reveal mt-6 font-display display-tight text-30 text-text text-pretty md:text-44">
            You know about VO₂ max, Zone 2, grip strength and progressive overload. You know
            exercise is the most powerful longevity tool there is.{" "}
            <span className="text-text-3">
              But your training lives in three apps and a spreadsheet. One for lifting, one for
              cardio, a note for protein. Nothing ties it together.
            </span>
          </p>
          <p className="mk-reveal mt-10 max-w-[38rem] text-17 text-text-2 text-pretty">
            You don&apos;t need another workout logger. You need one system that programs, tracks
            and scores every part of training that matters for the decades ahead, and gets out of
            the way between sets.
          </p>
        </div>
      </Container>
    </Section>
  );
}
