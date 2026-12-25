"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { passwordProblem } from "@/data/sync/auth-client";
import { AuthPage, FormError, FormSkeleton } from "../auth-parts";
import { PasswordField } from "../password-field";
import { resetPassword } from "../reset-client";

/**
 * The token from the mailed link (`/reset-password#token=…`): `undefined` until hydrated, `""` when
 * the link has none. It stays in the address until used, so a reload keeps working.
 */
function useResetToken(): string | undefined {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("hashchange", listener);
      return () => window.removeEventListener("hashchange", listener);
    },
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "",
    () => undefined,
  );
}

export function ResetForm() {
  const token = useResetToken();
  const [password, setPassword] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The token that was refused; a newer link opened in this tab gets the form again. */
  const [refused, setRefused] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token) return;
    setSubmitted(true);
    setError(null);
    if (passwordProblem(password)) return passwordRef.current?.focus();
    setBusy(true);
    const result = await resetPassword(token, password);
    setBusy(false);
    if (result.ok) {
      window.history.replaceState(null, "", window.location.pathname);
      setDone(true);
    } else if (result.expired) {
      setRefused(token);
    } else {
      setError(result.error);
    }
  }

  if (done) {
    return (
      <AuthPage title="Password changed" lead="You’re signed out everywhere. Sign in with your new password." outcome>
        <Button href="/login" variant="ember" size="lg" block className="mt-8">
          Sign in
        </Button>
      </AuthPage>
    );
  }

  if (token === "" || (token !== undefined && token === refused)) {
    return (
      <AuthPage title="This link no longer works" lead="Reset links work once, for 30 minutes." outcome={token !== ""}>
        <Button href="/forgot-password" variant="ember" size="lg" block className="mt-8">
          Get a new link
        </Button>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Set a new password">
      {token === undefined ? (
        <FormSkeleton fields={1} />
      ) : (
        <form className="mt-8 flex flex-col gap-4" noValidate onSubmit={onSubmit} aria-busy={busy || undefined}>
          {error ? <FormError>{error}</FormError> : null}
          <PasswordField
            ref={passwordRef}
            label="New password"
            name="new-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={submitted ? passwordProblem(password) : null}
            hint="At least 8 characters."
            disabled={busy}
            maxLength={128}
          />
          <Button type="submit" variant="ember" size="lg" block loading={busy} className="mt-2">
            {busy ? "Saving…" : "Save password"}
          </Button>
        </form>
      )}
    </AuthPage>
  );
}
