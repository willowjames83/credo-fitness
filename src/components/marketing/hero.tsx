import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Container } from "./section";
import { Vitruvian } from "./vitruvian";

function delay(ms: number): CSSProperties {
  return { "--d": `${ms}ms` } as CSSProperties;
}

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <Container className="grid items-center gap-12 pt-12 pb-16 md:pt-24 md:pb-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
        <div>
          <h1
            id="hero-title"
            className="mk-enter font-display display-tight text-[44px] leading-[1.02] text-text text-balance sm:text-72 sm:leading-[1.0]"
            style={delay(60)}
          >
            Evidence-backed training for <em className="italic">longevity.</em>
          </h1>
          <p
            className="mk-enter mt-7 max-w-[34rem] text-17 text-text-2 text-pretty"
            style={delay(140)}
          >
            Strength, cardio, stability and protein, programmed and scored in one place.
          </p>
          <div className="mk-enter mt-9 flex flex-wrap items-center gap-3" style={delay(200)}>
            <Button href="/app" variant="ember" size="lg" trailingIcon={<ArrowRight />}>
              Start free
            </Button>
            <span className="text-13 text-text-3">No card, no download</span>
          </div>
          <Link
            href="/fitness-test"
            className="mk-enter mt-3 inline-flex min-h-11 items-center rounded-control text-15 text-text-2 underline decoration-border-strong underline-offset-4 transition-colors duration-150 hover:text-text"
            style={delay(240)}
          >
            Or take the longevity fitness test
          </Link>
        </div>

        <div className="mk-enter mx-auto w-full max-w-[420px]" style={delay(120)}>
          <Vitruvian className="w-full" />
        </div>
      </Container>
    </section>
  );
}
