"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, CircleAlert, Eye, PencilLine, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import { RadioList } from "@/components/you/radio-list";
import { PasswordField } from "@/app/(auth)/password-field";
import { emailProblem, signIn } from "@/data/sync/auth-client";
import type { Scope } from "./api";

/**
 * The OAuth consent screen for MCP clients (`/oauth/authorize`). The authorization request is
 * validated server-side (`POST /api/mcp/oauth/authorize`) before anything is shown, and again
 * on approval; this component only collects the user's decision.
 */

const PARAMS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;

type Inspect =
  | { kind: "loading" }
  | { kind: "framed" }
  | { kind: "fatal"; message: string }
  | { kind: "ready"; client: { name: string; uri: string | null }; redirectHost: string; requestedScope: Scope; user: { email: string } | null };

async function post(body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch("/api/mcp/oauth/authorize", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // empty
  }
  return { status: res.status, data };
}

export function ConsentScreen() {
  const params = useSearchParams();
  const request = Object.fromEntries(PARAMS.map((k) => [k, params.get(k)]));
  const requestKey = JSON.stringify(request);
  const [state, setState] = useState<Inspect>({ kind: "loading" });
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      // Never render the consent inside someone else's frame (clickjacking).
      if (window.top !== window.self) return setState({ kind: "framed" });
      try {
        const { status, data } = await post({ action: "inspect", request: JSON.parse(requestKey) });
        if (!live) return;
        if (typeof data.redirectTo === "string") return window.location.replace(data.redirectTo);
        if (typeof data.fatal === "string") return setState({ kind: "fatal", message: data.fatal });
        if (status !== 200 || !data.client) {
          return setState({
            kind: "fatal",
            message: status === 503 ? "Accounts aren't available on this Credo server." : "This connection request isn't valid. Start again from the app.",
          });
        }
        setState({
          kind: "ready",
          client: data.client as { name: string; uri: string | null },
          redirectHost: String(data.redirectHost),
          requestedScope: data.requestedScope as Scope,
          user: (data.user as { email: string } | null) ?? null,
        });
      } catch {
        if (live) setState({ kind: "fatal", message: "Can't reach Credo right now. Check your connection and try again." });
      }
    })();
    return () => {
      live = false;
    };
  }, [requestKey, refresh]);

  if (state.kind === "loading") {
    return (
      <div className="flex flex-col gap-4 pt-6" aria-busy aria-label="Loading">
        <Skeleton className="h-12 w-3/4 rounded-control" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );
  }
  if (state.kind === "framed") {
    return <Problem message="For your safety, this page can't be shown inside another site. Open it in its own tab." />;
  }
  if (state.kind === "fatal") return <Problem message={state.message} />;
  if (!state.user) return <SignIn clientName={state.client.name} onSignedIn={() => setRefresh((n) => n + 1)} />;
  return <Decide request={JSON.parse(requestKey) as Record<string, string | null>} state={state} />;
}

function Problem({ message }: { message: string }) {
  return (
    <div className="pt-6">
      <h1 className="font-display display-tight text-44 text-text">Can&rsquo;t connect</h1>
      <Card padding="lg" className="mt-6" role="alert">
        <CircleAlert aria-hidden className="size-6 text-danger-ink" />
        <p className="mt-3 text-15 text-text-2">{message}</p>
        <Button href="/app/you/connections" variant="secondary" className="mt-5">
          Open Connections
        </Button>
      </Card>
    </div>
  );
}

function SignIn({ clientName, onSignedIn }: { clientName: string; onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = emailProblem(email) ?? (password ? null : "Enter your password.");
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const r = await signIn(email, password);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onSignedIn();
  }

  return (
    <div className="pt-6 pb-8">
      <h1 className="font-display display-tight text-44 text-text">Sign in to connect</h1>
      <p className="mt-3 text-17 text-text-2">
        <span className="font-semibold text-text">{clientName}</span> wants to connect to your Credo account.
      </p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4" noValidate>
        <TextField label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordField label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error ? (
          <p role="alert" className="text-13 text-danger-ink">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" size="lg" block loading={busy} className="mt-2">
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-13 text-text-2">
        No account yet? <a href="/signup" className="font-semibold text-text underline underline-offset-2">Create one</a>, then
        connect again from {clientName}.
      </p>
    </div>
  );
}

function Capability({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text [&_svg]:size-4">{icon}</span>
      <span className="pt-1 text-15 text-text-2">{children}</span>
    </li>
  );
}

function Decide({ request, state }: { request: Record<string, string | null>; state: Extract<Inspect, { kind: "ready" }> }) {
  const [scope, setScope] = useState<Scope>(state.requestedScope);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(action: "approve" | "deny") {
    if (busy) return;
    setBusy(action);
    setError(null);
    try {
      const { status, data } = await post({ action, request, scope });
      if (typeof data.redirectTo === "string") return window.location.assign(data.redirectTo);
      setError(status === 401 ? "Your session ended. Reload the page and sign in again." : String(data.message ?? "Something went wrong. Try again."));
    } catch {
      setError("Can't reach Credo right now. Check your connection and try again.");
    }
    setBusy(null);
  }

  return (
    <div className="pt-6 pb-8">
      <p className="label-caps text-text-3">Connect to Credo</p>
      <h1 className="mt-2 font-display display-tight text-44 text-text">Allow {state.client.name}?</h1>
      <p className="mt-3 text-17 text-text-2">
        It wants to use the Credo account <span className="font-semibold break-all text-text">{state.user!.email}</span>.
      </p>

      <Card padding="lg" className="mt-8">
        <p className="label-caps text-text-3">It will be able to</p>
        <ul className="mt-4 flex flex-col gap-3.5">
          <Capability icon={<Eye />}>See your profile, scores, workouts, cardio, protein, benchmarks and programs.</Capability>
          {scope === "read_write" ? (
            <Capability icon={<PencilLine />}>Log workouts, cardio, protein, tests and body metrics, and change your programs and exercise preferences.</Capability>
          ) : null}
          <Capability icon={<ShieldCheck />}>Nothing else: not your password, not other people&rsquo;s data. Disconnect any time in You → Connect Claude.</Capability>
        </ul>
      </Card>

      {state.requestedScope === "read_write" ? (
        <div className="mt-6">
          <p className="mb-2 text-15 font-semibold text-text">Access</p>
          <RadioList
            label="Access"
            value={scope}
            onValueChange={setScope}
            options={[
              { value: "read_write", label: "Read and write", description: "Read your data and log sessions you describe." },
              { value: "read", label: "Read only", description: "Look, never change anything." },
            ]}
          />
        </div>
      ) : null}

      <p className="mt-6 flex gap-2 text-13 text-text-2">
        <BookOpen aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          The app named itself &ldquo;{state.client.name}&rdquo;. After you choose, you&rsquo;ll go back to{" "}
          <span className="font-mono break-all text-text">{state.redirectHost}</span> — only allow it if that is the app you
          are connecting.
        </span>
      </p>

      {error ? (
        <p role="alert" className="mt-4 text-13 text-danger-ink">
          {error}
        </p>
      ) : null}

      <div className="mt-8 flex flex-col gap-2.5 sm:flex-row-reverse">
        <Button variant="ember" size="lg" block loading={busy === "approve"} disabled={busy !== null} onClick={() => decide("approve")}>
          Allow
        </Button>
        <Button variant="secondary" size="lg" block loading={busy === "deny"} disabled={busy !== null} onClick={() => decide("deny")}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
