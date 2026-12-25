"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { emailProblem, normaliseEmail } from "@/data/sync/auth-client";
import { useFeatures } from "@/lib/features";
import { AuthPage, FormError, FormSkeleton } from "../auth-parts";
import { useWithNext } from "../next-path";
import { requestReset } from "../reset-client";

/**
 * Ask for a reset link. The confirmation is worded the same for every address, as the server's
 * answer is: it never says whether an account exists.
 */
export function ForgotForm() {
  const features = useFeatures();
  const withNext = useWithNext();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [phase, setPhase] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // The router keeps this page alive after leaving it: coming back starts from the form again.
  useEffect(() => () => setPhase("idle"), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== "idle") return;
    setSubmitted(true);
    setError(null);
    if (emailProblem(email)) return emailRef.current?.focus();
    setPhase("sending");
    const result = await requestReset(email);
    if (!result.ok) setError(result.error);
    setPhase(result.ok ? "sent" : "idle");
  }

  const back = (
    <Button href={withNext("/login")} variant="ghost" size="lg" block>
      Back to sign in
    </Button>
  );

  if (!features.loading && !features.mail) {
    return (
      <AuthPage title="Forgot your password?" lead="Password reset isn’t available here.">
        <div className="mt-8">{back}</div>
      </AuthPage>
    );
  }

  if (phase === "sent") {
    return (
      <AuthPage title="Check your email" outcome>
        <div className="mt-3 max-w-[38ch] text-17 text-text-2">
          <p>
            If <span className="font-semibold break-words text-text">{normaliseEmail(email)}</span> has an account, a
            link to set a new password is on its way.
          </p>
          <p className="mt-3 text-15">It works once and expires in 30 minutes. Nothing yet? Look in your spam folder.</p>
        </div>
        <div className="mt-8 flex flex-col gap-2">
          <Button variant="secondary" size="lg" block onClick={() => setPhase("idle")}>
            Try again
          </Button>
          {back}
        </div>
      </AuthPage>
    );
  }

  const busy = phase === "sending";
  return (
    <AuthPage title="Forgot your password?" lead="We’ll email you a link to set a new one.">
      {features.loading ? (
        <FormSkeleton fields={1} />
      ) : (
        <form className="mt-8 flex flex-col gap-4" noValidate onSubmit={onSubmit} aria-busy={busy || undefined}>
          {error ? <FormError>{error}</FormError> : null}
          <TextField
            ref={emailRef}
            label="Email"
            type="email"
            name="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={submitted ? emailProblem(email) : null}
            disabled={busy}
            maxLength={254}
          />
          <div className="mt-2 flex flex-col gap-2">
            <Button type="submit" variant="ember" size="lg" block loading={busy}>
              {busy ? "Sending…" : "Email me a link"}
            </Button>
            {back}
          </div>
        </form>
      )}
    </AuthPage>
  );
}
