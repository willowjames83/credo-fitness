import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "How Credo handles your data: stored on your device first, synced only if you make an account.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      updated="November 2026"
      intro={
        <p>
          Credo is built to keep your training data on your device. You can use it without an
          account, and nothing you log leaves your browser unless you choose a feature that needs
          it. This page explains what is stored where, who else is involved, and how to take your
          data with you or delete it.
        </p>
      }
    >
      <h2>What Credo stores on your device</h2>
      <p>
        Everything you enter (your profile, workouts, sets, cardio sessions, stability work,
        protein, benchmarks, body measurements and settings) is saved in your browser&apos;s own
        storage (IndexedDB) on the device you are using. It stays there until you delete it, clear
        your browser&apos;s site data, or uninstall the app.
      </p>
      <p>
        Scores, records and trends are calculated on your device from what you log. Credo does not
        store or send them separately.
      </p>
      <p>
        Credo also uses a small amount of local storage for preferences such as your theme, and a
        service worker cache so the app opens without a connection. These contain app files, not
        your training data.
      </p>

      <h2>If you create an account</h2>
      <p>
        An account is optional. If you create one, Credo stores your email address and a securely
        hashed password, and keeps a session cookie so you stay signed in. Your training records are
        then synced to Credo&apos;s server so you can use them on more than one device. Data you
        logged before signing up is attached to your account at that point.
      </p>
      <p>
        The server keeps a copy of your synced records only so it can sync them. Deleting a record
        in the app deletes it on the server at the next sync.
      </p>

      <h2>The AI coach</h2>
      <p>
        The coach is optional. When you send it a message, that message and a summary of your
        relevant training data (for example your profile, scores, recent sessions, cardio and
        protein) are sent from Credo&apos;s server to Anthropic, which provides the Claude model
        that writes the reply. Nothing is sent to Anthropic if you don&apos;t use the coach or
        AI-generated plans. Anthropic processes this data under its own commercial terms and privacy
        policy.
      </p>
      <p>
        If you connect Claude to Credo through MCP, Claude can read and update your Credo data with
        the access you grant. You can revoke that access in the app at any time.
      </p>

      <h2>Payments</h2>
      <p>
        If you buy Pro, payment is handled by Stripe. Card details go directly to Stripe and are
        never seen or stored by Credo. Credo keeps a record of your plan and subscription status so
        it knows which features to unlock.
      </p>

      <h2>What Credo doesn&apos;t do</h2>
      <ul>
        <li>Credo does not sell your data or share it with advertisers.</li>
        <li>Credo does not run third-party advertising or tracking scripts in the app.</li>
        <li>
          Credo does not connect to Apple Health, wearables or other fitness services. Health
          metrics are entered by you.
        </li>
      </ul>

      <h2>Your data, your call</h2>
      <p>
        In the app, under <strong>You → Data</strong>, you can export everything you have logged as
        JSON or CSV, import it again, and delete all of your data from the device. If you have an
        account, deleting your data there also removes your synced records from the server.
      </p>

      <h2>Health information</h2>
      <p>
        Some of what you log, such as body weight or heart-rate data, can be sensitive. Credo uses
        it only to run the app for you. Credo is a training tool and does not provide medical
        advice.
      </p>

      <h2>Changes and questions</h2>
      <p>
        If this policy changes, the date at the top will change with it. If you have questions about
        your data, contact the Credo team. See also the <Link href="/terms">Terms</Link>.
      </p>
    </LegalPage>
  );
}
