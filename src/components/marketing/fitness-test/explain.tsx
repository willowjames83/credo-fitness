import { Plus } from "lucide-react";
import { CREDO_TEN } from "@/domain/catalog/benchmarks";
import { FITNESS_TEST_GYM, FITNESS_TEST_HOME } from "@/domain/scoring/fitness-test";
import { ESTIMATED, FAQS, SHOWS, STANDARDS, listOf } from "./content";

const NAME = new Map(CREDO_TEN.map((b) => [b.id, b.name]));
const H2 = "font-display display-tight text-30 text-text text-balance";
const PROSE = "mt-4 flex flex-col gap-4 text-15 leading-[1.7] text-text-2 text-pretty";

/** The crawlable half of the page: what the tests show, how to do them and how scoring works. */
export function Explain() {
  return (
    <div className="mx-auto flex max-w-[42rem] flex-col gap-16">
      <section aria-labelledby="shows-title">
        <h2 id="shows-title" className={H2}>
          What each test shows
        </h2>
        <dl className="mt-6 divide-y divide-border border-y border-border">
          {[...FITNESS_TEST_HOME, ...FITNESS_TEST_GYM].map((id) => (
            <div key={id} className="py-3 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="text-15 font-semibold text-text">{NAME.get(id)}</dt>
              <dd className="text-15 text-text-2">{SHOWS[id]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="safely-title">
        <h2 id="safely-title" className={H2}>
          How to test safely
        </h2>
        <div className={PROSE}>
          <p>
            Warm up for five to ten minutes and rest a few minutes between tests. Stop a test when your form breaks, not
            when you collapse, and stop at once if something hurts.
          </p>
          <p>
            Bench and squat with safety arms or a spotter. Lifts do not need a true one-rep max: a set of 12 reps or fewer
            is enough. If you have a health condition, are pregnant or are coming back from an injury, check with a
            clinician first.
          </p>
        </div>
      </section>

      <section aria-labelledby="percentiles-title">
        <h2 id="percentiles-title" className={H2}>
          How the percentiles are worked out
        </h2>
        <div className={PROSE}>
          <p>
            A percentile says how many people out of 100 you would match or beat. The 70th means about 70 of 100 people of
            your sex and age group. The groups are 18–29, 30–39, 40–49, 50–59 and 60 and over.
          </p>
          <p>
            {listOf(STANDARDS)} use strength standards: the load divided by your bodyweight, by sex and age. For the
            lifts, your set is first turned into an estimated one-rep max.
          </p>
          <p>
            {listOf(ESTIMATED)} use estimated norms: tables we put together without one authoritative population source.
            Read those percentiles as a guide. Each one is marked in your results.
          </p>
        </div>
      </section>

      <section aria-labelledby="faq">
        <h2 id="faq" className={H2}>
          Frequently asked questions
        </h2>
        <div className="mt-6 divide-y divide-border border-y border-border">
          {FAQS.map((faq) => (
            <details key={faq.question} className="mk-faq group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-17 font-semibold text-text">
                <h3>{faq.question}</h3>
                <Plus aria-hidden className="mk-faq-icon size-5 shrink-0 text-text-3 transition-transform duration-200" />
              </summary>
              <p className="pb-5 text-15 leading-[1.7] text-text-2">{faq.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
