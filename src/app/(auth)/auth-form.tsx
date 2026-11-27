"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleAlert, CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import { AccountConflictDialog } from "@/app/app/you/account/conflict-dialog";
import { emailProblem, passwordProblem, signIn, signUp } from "@/data/sync/auth-client";
import { notifySignedIn, type SessionInfo } from "@/data/sync";
import { useFeatures } from "@/lib/features";
import { PasswordField } from "./password-field";

type Mode = "login" | "signup";

const COPY: Record<Mode, { title: string; lead: string; submit: string; busy: string }> = {
  login: {
    title: "Welcome back",
    lead: "Sign in to sync your training across your devices.",
    submit: "Sign in",
    busy: "Signing in…",
  },
  signup: {
    title: "Create your account",
    lead: "Back up your training and pick it up on any device. Everything already on this device comes with you.",
    submit: "Create account",
    busy: "Creating account…",
  },
};

/**
 * Where to go after signing in: `?next=` when it is a path inside the app (the plan page sends
 * people here to buy Pro), else Today. Never another origin.
 */
function nextPath(): string {
  if (typeof window === "undefined") return "/app";
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/app") && !next.startsWith("//") ? next : "/app";
}

/** Keeps `?next=` on the sign-in / sign-up cross links (read after hydration, so markup matches). */
function useWithNext(): (path: string) => string {
  const next = useSyncExternalStore(
    () => () => {},
    nextPath,
    () => "/app",
  );
  return (path) => (next === "/app" ? path : `${path}?next=${encodeURIComponent(next)}`);
}

/** Waits for the first sync after sign-in, but never longer than this before opening the app. */
const FIRST_SYNC_WAIT_MS = 8_000;

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const features = useFeatures();
  const copy = COPY[mode];
  const withNext = useWithNext();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);
  const [phase, setPhase] = useState<"idle" | "submitting" | "syncing">("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SessionInfo | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const emailError = touched.email || submitted ? emailProblem(email) : null;
  // Sign-in only checks presence: never hint at the password rules of an existing account.
  const passwordError =
    touched.password || submitted
      ? mode === "signup"
        ? passwordProblem(password)
        : password
          ? null
          : "Enter your password."
      : null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== "idle") return;
    setSubmitted(true);
    setError(null);
    setNotice(null);
    const eProblem = emailProblem(email);
    const pProblem = mode === "signup" ? passwordProblem(password) : password ? null : "Enter your password.";
    if (eProblem) return emailRef.current?.focus();
    if (pProblem) return passwordRef.current?.focus();

    setPhase("submitting");
    const result = mode === "signup" ? await signUp(email, password) : await signIn(email, password);
    if (!result.ok) {
      setPhase("idle");
      setError(result.error);
      return;
    }

    const session = { userId: result.user.id, email: result.user.email };
    setPhase("syncing");
    const outcome = await Promise.race([
      notifySignedIn(session),
      new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), FIRST_SYNC_WAIT_MS)),
    ]);
    if (outcome === "conflict") {
      setConflict(session);
      return;
    }
    router.replace(nextPath());
  }

  const busy = phase !== "idle";
  const accountsOff = !features.loading && !features.accounts;

  return (
    <div className="flex flex-1 flex-col pt-6 pb-8 sm:pt-12">
      <h1 className="font-display display-tight text-44 text-text">{copy.title}</h1>
      <p className="mt-3 max-w-[34ch] text-17 text-text-2">{copy.lead}</p>

      {features.loading ? (
        <div className="mt-8 flex flex-col gap-4" aria-hidden>
          <Skeleton className="h-[74px] rounded-control" />
          <Skeleton className="h-[74px] rounded-control" />
          <Skeleton className="mt-2 h-13 rounded-control" />
        </div>
      ) : accountsOff ? (
        <Card className="mt-8" padding="lg">
          <CloudOff aria-hidden className="size-6 text-text-2" />
          <h2 className="mt-3 text-17 font-semibold">Accounts aren&rsquo;t available here</h2>
          <p className="mt-1.5 text-15 text-text-2">
            This Credo server isn&rsquo;t set up for accounts, so there&rsquo;s nothing to sign in to. Everything you log
            is saved on this device and works offline.
          </p>
          <Button href="/app" variant="primary" size="lg" block className="mt-5" trailingIcon={<ArrowRight />}>
            Continue to Credo
          </Button>
        </Card>
      ) : (
        <form className="mt-8 flex flex-col gap-4" noValidate onSubmit={onSubmit} aria-busy={busy || undefined}>
          {error ? (
            <div
              role="alert"
              className="flex gap-2.5 rounded-control bg-danger-tint px-3.5 py-3 text-15 text-danger-ink animate-rise"
            >
              <CircleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0" />
              <p>{error}</p>
            </div>
          ) : null}
          {notice ? (
            <p role="status" className="rounded-control bg-surface-2 px-3.5 py-3 text-15 text-text-2">
              {notice}
            </p>
          ) : null}

          <TextField
            ref={emailRef}
            label="Email"
            type="email"
            name="email"
            inputMode="email"
            autoComplete={mode === "signup" ? "email" : "username"}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: email !== "" || t.email }))}
            error={emailError}
            disabled={busy}
            maxLength={254}
          />
          <PasswordField
            ref={passwordRef}
            label="Password"
            name="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, password: password !== "" || t.password }))}
            error={passwordError}
            hint={mode === "signup" ? "At least 8 characters." : undefined}
            disabled={busy}
            maxLength={128}
          />

          <Button type="submit" variant="ember" size="lg" block loading={busy} className="mt-2">
            {phase === "syncing" ? "Syncing your data…" : busy ? copy.busy : copy.submit}
          </Button>

          <p className="text-center text-15 text-text-2">
            {mode === "login" ? (
              <>
                New to Credo?{" "}
                <Link href={withNext("/signup")} className="font-semibold text-text underline-offset-4 hover:underline">
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link href={withNext("/login")} className="font-semibold text-text underline-offset-4 hover:underline">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </form>
      )}

      <div className="mt-auto pt-10">
        <div className="border-t border-border pt-5">
          <Link
            href="/app"
            className="group flex min-h-11 items-center justify-between gap-3 rounded-control text-15 font-semibold text-text"
          >
            <span>
              Continue without an account
              <span className="mt-0.5 block text-13 font-normal text-text-3">
                Everything stays on this device. You can sign up later.
              </span>
            </span>
            <ArrowRight aria-hidden className="size-[18px] shrink-0 text-text-2 transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      <AccountConflictDialog
        session={conflict}
        onResolved={(choice) => {
          setConflict(null);
          if (choice === "replace") {
            router.replace(nextPath());
          } else {
            setPhase("idle");
            setPassword("");
            setNotice("You're signed out. The data on this device is unchanged.");
          }
        }}
      />
    </div>
  );
}
