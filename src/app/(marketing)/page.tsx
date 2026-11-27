import Link from "next/link";

/** Placeholder landing page. The marketing workstream replaces this file. */
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-gutter py-16">
      <p className="label-caps text-text-2">Train for longevity</p>
      <h1 className="font-display display-tight text-72 text-text">Credo</h1>
      <p className="text-17 text-text-2">
        Strength, stability, cardio and nutrition. One app. One score.
      </p>
      <div>
        <Link
          href="/app"
          className="inline-flex h-13 items-center rounded-control bg-ember px-6 text-17 font-semibold text-on-ember transition-transform active:scale-[0.98]"
        >
          Open the app
        </Link>
      </div>
    </main>
  );
}
