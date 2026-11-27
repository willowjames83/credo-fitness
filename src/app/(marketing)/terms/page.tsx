import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using Credo, written plainly.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms"
      updated="November 2026"
      intro={
        <p>
          These terms cover your use of Credo, the web app and this website. By using Credo you
          agree to them. They are short on purpose; if anything is unclear, the plain meaning is the
          one we intend.
        </p>
      }
    >
      <h2>Not medical advice</h2>
      <p>
        Credo gives you training plans, recommended loads, scores and information about exercise and
        protein. It is not a medical service and does not diagnose, treat or prevent any condition.
        Exercise carries a risk of injury. Check with a qualified clinician before starting a new
        programme, especially if you have a health condition, are pregnant, or are returning from
        injury, and stop if something hurts. You are responsible for how you train.
      </p>

      <h2>Your account and your data</h2>
      <ul>
        <li>
          You can use Credo without an account. Your data is then stored only in your browser.
        </li>
        <li>
          If you create an account, keep your password safe. You are responsible for activity on
          your account.
        </li>
        <li>
          Your training data belongs to you. You can export it or delete it at any time from the
          app. How it is handled is described in the <Link href="/privacy">Privacy</Link> page.
        </li>
        <li>
          Data stored only on your device can be lost if you clear your browser data or lose the
          device. Export regularly, or create an account to sync.
        </li>
      </ul>

      <h2>Free and Pro</h2>
      <p>
        The Free plan is free. Pro is a paid plan offered monthly ($19.99), yearly ($149.99) or as a
        one-time lifetime purchase ($299.99), in US dollars. Payments are processed by Stripe.
      </p>
      <ul>
        <li>Subscriptions renew automatically at the end of each period until you cancel.</li>
        <li>
          You can cancel any time from the app. Pro stays active until the end of the period you
          have paid for.
        </li>
        <li>
          If Pro ends, your logged data stays yours and remains visible. Pro-only features lock
          again.
        </li>
        <li>
          Prices may change in future; changes will not affect a period you have already paid for.
        </li>
      </ul>

      <h2>The AI coach</h2>
      <p>
        The coach and AI-generated plans are produced by a language model. They can be wrong. Treat
        their suggestions as you would advice from a knowledgeable friend: use your judgement, and
        don&apos;t follow anything that seems unsafe.
      </p>

      <h2>Fair use</h2>
      <p>
        Don&apos;t misuse Credo: no attempts to break or overload the service, access other
        people&apos;s data, or resell the service. Usage of the coach and other server features may
        be rate-limited to keep the service available for everyone.
      </p>

      <h2>The service</h2>
      <p>
        Credo is provided as it is. We work to keep it available and correct, but we can&apos;t
        promise it will always be error-free or uninterrupted. To the extent the law allows, Credo
        is not liable for indirect losses arising from your use of the app. Nothing in these terms
        limits rights you have under consumer law that can&apos;t be limited.
      </p>

      <h2>Changes</h2>
      <p>
        If these terms change, the date at the top will change with them. Continuing to use Credo
        after a change means you accept the updated terms.
      </p>
    </LegalPage>
  );
}
