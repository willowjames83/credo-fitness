"use client";

import { UpgradePrompt, refreshBillingStatus } from "@/components/billing";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  CircleAlert,
  CloudOff,
  KeyRound,
  LogIn,
  MessageSquareText,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SectionHeader } from "@/components/ui/section-header";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tab, TabList, TabPanel, Tabs } from "@/components/ui/tabs";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import { RadioList } from "@/components/you/radio-list";
import { getSession } from "@/data/sync/auth-client";
import { useFeatures } from "@/lib/features";
import { useNow } from "@/lib/app-hooks";
import { SITE_URL } from "@/lib/site-url";
import {
  copyText,
  createToken,
  disconnectApp,
  listConnections,
  relativeTime,
  revokeToken,
  type OauthConnection,
  type Scope,
  type TokenSummary,
} from "./api";
import { CodeBlock } from "./code-block";

const SCOPE_LABEL: Record<Scope, string> = { read: "Read only", read_write: "Read and write" };

const EXPIRY_OPTIONS = [
  { value: "never", label: "Never" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
] as const;
type Expiry = (typeof EXPIRY_OPTIONS)[number]["value"];

type State =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; tokens: TokenSummary[]; connections: OauthConnection[]; mcpAllowed: boolean };

export function ConnectionsScreen() {
  const features = useFeatures();
  const [state, setState] = useState<State>({ kind: "loading" });
  /** The secret of a token created in this visit, so the setup snippets can include it. */
  const [fresh, setFresh] = useState<{ id: string; token: string } | null>(null);

  const load = useCallback(async () => {
    const session = await getSession();
    if (!session.ok) return setState({ kind: "error", message: session.error });
    if (!session.user) return setState({ kind: "signed_out" });
    const r = await listConnections();
    if (!r.ok)
      return setState(
        r.status === 401 ? { kind: "signed_out" } : { kind: "error", message: r.error },
      );
    setState({
      kind: "ready",
      tokens: r.tokens,
      connections: r.connections,
      mcpAllowed: r.mcpAllowed,
    });
  }, []);

  useEffect(() => {
    if (!features.accounts) return;
    let live = true;
    (async () => {
      const session = await getSession();
      if (!live) return;
      if (!session.ok) return setState({ kind: "error", message: session.error });
      if (!session.user) return setState({ kind: "signed_out" });
      const r = await listConnections();
      if (!live) return;
      if (!r.ok)
        return setState(
          r.status === 401 ? { kind: "signed_out" } : { kind: "error", message: r.error },
        );
      setState({
        kind: "ready",
        tokens: r.tokens,
        connections: r.connections,
        mcpAllowed: r.mcpAllowed,
      });
    })();
    return () => {
      live = false;
    };
  }, [features.accounts]);

  return (
    <div className="flex flex-col gap-8 pb-8">
      <Intro />
      {features.loading ? (
        <LoadingState />
      ) : !features.accounts ? (
        <AccountsDisabled />
      ) : state.kind === "loading" ? (
        <LoadingState />
      ) : state.kind === "signed_out" ? (
        <SignedOut />
      ) : state.kind === "error" ? (
        <ErrorState message={state.message} onRetry={() => void load()} />
      ) : (
        <>
          {!state.mcpAllowed ? (
            <UpgradePrompt
              feature="mcp"
              locked
              title="Connect Claude with Pro"
              description="Tokens you already made stay listed here."
            />
          ) : null}
          {state.connections.length > 0 ? (
            <AppsSection
              connections={state.connections}
              onDisconnected={(id) =>
                setState({ ...state, connections: state.connections.filter((c) => c.id !== id) })
              }
            />
          ) : null}
          {state.mcpAllowed ? <ConnectSection /> : null}
          <TokensSection
            tokens={state.tokens}
            canCreate={state.mcpAllowed}
            freshToken={fresh?.token ?? null}
            onCreated={(summary, token) => {
              setFresh({ id: summary.id, token });
              setState({ ...state, tokens: [summary, ...state.tokens] });
            }}
            onRevoked={(id) => {
              if (fresh?.id === id) setFresh(null);
              setState({
                ...state,
                tokens: state.tokens.map((t) =>
                  t.id === id ? { ...t, revokedAt: Date.now() } : t,
                ),
              });
            }}
          />
          {state.mcpAllowed ? <Examples /> : null}
        </>
      )}
    </div>
  );
}

function Intro() {
  return (
    <p className="-mt-2 max-w-[60ch] text-17 text-text-2">
      Claude reads your training and logs sessions for you. Disconnect any time.
    </p>
  );
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-4" aria-busy aria-label="Loading connections">
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-48 rounded-card" />
    </div>
  );
}

function AccountsDisabled() {
  return (
    <Card padding="lg">
      <CloudOff aria-hidden className="size-6 text-text-2" />
      <h2 className="mt-3 text-17 font-semibold">Connecting Claude needs an account</h2>
      <p className="mt-1.5 text-15 text-text-2">
        Accounts aren&rsquo;t available here, so your data stays on this device.
      </p>
    </Card>
  );
}

function SignedOut() {
  return (
    <Card padding="lg">
      <LogIn aria-hidden className="size-6 text-text-2" />
      <h2 className="mt-3 text-17 font-semibold">Sign in to connect Claude</h2>
      <p className="mt-1.5 text-15 text-text-2">
        What you&rsquo;ve logged here comes with you when you sign up.
      </p>
      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
        <Button href="/login" variant="primary" size="lg" className="sm:flex-1">
          Sign in
        </Button>
        <Button href="/signup" variant="secondary" size="lg" className="sm:flex-1">
          Create an account
        </Button>
      </div>
    </Card>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card padding="lg" role="alert">
      <CircleAlert aria-hidden className="size-6 text-danger-ink" />
      <h2 className="mt-3 text-17 font-semibold">Couldn&rsquo;t load your connections</h2>
      <p className="mt-1.5 text-15 text-text-2">{message}</p>
      <Button variant="secondary" className="mt-5" onClick={onRetry}>
        Try again
      </Button>
    </Card>
  );
}

// ───────────────────────────── tokens ─────────────────────────────

function tokenStatus(t: TokenSummary, now: number): { label: string; live: boolean } {
  if (t.revokedAt) return { label: "Revoked", live: false };
  if (t.expiresAt && t.expiresAt <= now) return { label: "Expired", live: false };
  return { label: SCOPE_LABEL[t.scope], live: true };
}

function TokensSection({
  tokens,
  canCreate,
  freshToken,
  onCreated,
  onRevoked,
}: {
  tokens: TokenSummary[];
  /** A token created in this visit, so the setup commands can include it. */
  freshToken: string | null;
  /** Free (after the trial) keeps its tokens listed and revocable, but cannot make new ones. */
  canCreate: boolean;
  onCreated: (summary: TokenSummary, token: string) => void;
  onRevoked: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState(false);
  const [revoking, setRevoking] = useState<TokenSummary | null>(null);
  const now = useNow();

  return (
    <section>
      <SectionHeader
        title="Access tokens"
        description="For Claude Code and other clients."
        action={
          canCreate && tokens.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Plus />}
              onClick={() => setOpen(true)}
            >
              New token
            </Button>
          ) : undefined
        }
      />
      {tokens.length === 0 ? (
        <Card padding="lg" muted>
          <p className="flex items-center gap-2.5 text-15 font-semibold text-text">
            <KeyRound aria-hidden className="size-5 text-text-2" />
            No tokens yet
          </p>
          {canCreate ? (
            <Button
              variant="secondary"
              className="mt-4"
              leadingIcon={<Plus />}
              onClick={() => setOpen(true)}
            >
              Create a token
            </Button>
          ) : null}
        </Card>
      ) : (
        <ul className="overflow-hidden rounded-card border border-border bg-surface [&>li+li]:border-t [&>li+li]:border-border">
          {tokens.map((t) => {
            const status = tokenStatus(t, now);
            return (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        status.live
                          ? "truncate text-15 font-semibold text-text"
                          : "truncate text-15 font-semibold text-text-3"
                      }
                    >
                      {t.name}
                    </span>
                    <Badge
                      tone={
                        status.live ? (t.scope === "read_write" ? "ember" : "neutral") : "danger"
                      }
                      variant="soft"
                    >
                      {status.label}
                    </Badge>
                  </p>
                  <p className="mt-1 text-13 text-text-2">
                    <span className="font-mono">…{t.hint}</span> · Created{" "}
                    {relativeTime(t.createdAt, now)} ·{" "}
                    {t.lastUsedAt ? `Used ${relativeTime(t.lastUsedAt, now)}` : "Never used"}
                    {t.expiresAt && status.live
                      ? ` · Expires ${relativeTime(t.expiresAt, now)}`
                      : ""}
                  </p>
                </div>
                {status.live ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-ink"
                    onClick={() => setRevoking(t)}
                    aria-label={`Revoke ${t.name}`}
                  >
                    Revoke
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Button variant="ghost" size="sm" className="mt-2" onClick={() => setSetup(true)}>
        Setup for Claude Code and other clients
      </Button>

      <CreateTokenSheet open={open} onOpenChange={setOpen} onCreated={onCreated} />
      <SetupSheet open={setup} onOpenChange={setSetup} token={freshToken} />

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={`Revoke “${revoking?.name ?? ""}”?`}
        description="Anything using this token stops working right away. This can't be undone; you can always create a new token."
        confirmLabel="Revoke token"
        destructive
        onConfirm={async () => {
          if (!revoking) return;
          const r = await revokeToken(revoking.id);
          if (!r.ok) {
            toast({ title: "Couldn't revoke the token", description: r.error, type: "error" });
            return;
          }
          onRevoked(revoking.id);
          toast({ title: "Token revoked", type: "success" });
          setRevoking(null);
        }}
      />
    </section>
  );
}

function CreateTokenSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (summary: TokenSummary, token: string) => void;
}) {
  const [name, setName] = useState("Claude");
  const [scope, setScope] = useState<Scope>("read_write");
  const [expiry, setExpiry] = useState<Expiry>("never");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  // MCP access is Pro: a 402 shows the upgrade prompt, never an error.
  const [refused, setRefused] = useState(false);

  function reset(next: boolean) {
    if (!next) {
      setCreated(null);
      setError(null);
      setName("Claude");
      setScope("read_write");
      setExpiry("never");
    }
    onOpenChange(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Give the token a name, like “Claude Desktop”.");
    setBusy(true);
    setError(null);
    const r = await createToken({
      name: name.trim(),
      scope,
      expiresInDays: expiry === "never" ? null : Number(expiry),
    });
    setBusy(false);
    if (!r.ok && r.status === 402) {
      setRefused(true);
      void refreshBillingStatus();
      return;
    }
    if (!r.ok) return setError(r.error);
    setCreated(r.token);
    onCreated(r.summary, r.token);
  }

  const token = created ?? null;
  return (
    <Sheet
      open={open}
      onOpenChange={reset}
      title={token ? "Copy your token" : "New access token"}
      description={token ? undefined : "Use it in one client. You can revoke it at any time."}
      dismissible={!busy}
      footer={
        token ? (
          <Button variant="primary" size="lg" block onClick={() => reset(false)}>
            Done
          </Button>
        ) : (
          <Button type="submit" form="create-token" variant="ember" size="lg" block loading={busy}>
            Create token
          </Button>
        )
      }
    >
      {token ? (
        <div className="flex flex-col gap-4">
          <p className="flex gap-2.5 rounded-control bg-warning-tint px-3.5 py-3 text-15 text-warning-ink">
            <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>
              This is the only time Credo shows this token. Copy it now and keep it somewhere safe —
              anyone with it can
              {scope === "read_write" ? " read and log" : " read"} your training data.
            </span>
          </p>
          <CodeBlock code={token} label="access token" />
          <Button
            variant="secondary"
            block
            onClick={async () =>
              toast(
                (await copyText(token))
                  ? { title: "Token copied", type: "success" }
                  : {
                      title: "Couldn't copy",
                      description: "Select the token and copy it by hand.",
                      type: "error",
                    },
              )
            }
          >
            Copy token
          </Button>
          <p className="text-13 text-text-2">
            The setup for Claude Code now includes it, ready to paste.
          </p>
        </div>
      ) : (
        <form id="create-token" onSubmit={submit} className="flex flex-col gap-5" noValidate>
          <TextField
            label="Name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
          <div>
            <p className="mb-2 text-15 font-semibold text-text">Access</p>
            <RadioList
              label="Access"
              value={scope}
              onValueChange={setScope}
              options={[
                {
                  value: "read_write",
                  label: "Read and write",
                  description:
                    "Claude can read your data and log workouts, cardio, protein and tests.",
                },
                {
                  value: "read",
                  label: "Read only",
                  description: "Claude can look but never change anything.",
                },
              ]}
            />
          </div>
          <Select<Expiry>
            label="Expires"
            options={EXPIRY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={expiry}
            onValueChange={(v) => v && setExpiry(v)}
          />
          {error ? (
            <p role="alert" className="text-13 text-danger-ink">
              {error}
            </p>
          ) : null}
          {refused ? <UpgradePrompt feature="mcp" locked variant="inline" /> : null}
        </form>
      )}
    </Sheet>
  );
}

// ───────────────────────────── OAuth apps ─────────────────────────────

function AppsSection({
  connections,
  onDisconnected,
}: {
  connections: OauthConnection[];
  onDisconnected: (id: string) => void;
}) {
  const [target, setTarget] = useState<OauthConnection | null>(null);
  const now = useNow();
  return (
    <section>
      <SectionHeader title="Connected apps" />
      <ul className="overflow-hidden rounded-card border border-border bg-surface [&>li+li]:border-t [&>li+li]:border-border">
        {connections.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="truncate text-15 font-semibold text-text">{c.clientName}</span>
                <Badge tone={c.scope === "read_write" ? "ember" : "neutral"}>
                  {SCOPE_LABEL[c.scope]}
                </Badge>
              </p>
              <p className="mt-1 text-13 text-text-2">
                Connected {relativeTime(c.createdAt, now)} ·{" "}
                {c.lastUsedAt ? `Used ${relativeTime(c.lastUsedAt, now)}` : "Not used yet"}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger-ink"
              onClick={() => setTarget(c)}
              aria-label={`Disconnect ${c.clientName}`}
            >
              Disconnect
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={`Disconnect ${target?.clientName ?? ""}?`}
        description="It loses access to your Credo data right away. Connect again from the app whenever you like."
        confirmLabel="Disconnect"
        destructive
        onConfirm={async () => {
          if (!target) return;
          const r = await disconnectApp(target.id);
          if (!r.ok) {
            toast({ title: "Couldn't disconnect", description: r.error, type: "error" });
            return;
          }
          onDisconnected(target.id);
          toast({ title: `${target.clientName} disconnected`, type: "success" });
          setTarget(null);
        }}
      />
    </section>
  );
}

// ───────────────────────────── setup ─────────────────────────────

function useServerUrl(): string {
  const [url, setUrl] = useState(`${SITE_URL}/api/mcp`);
  useEffect(() => {
    // The address actually in use is only known in the browser; it replaces the configured one.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(`${window.location.origin}/api/mcp`);
  }, []);
  return url;
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-13 text-text-2">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-15 text-text-2">{children}</div>
    </li>
  );
}

/** The simplest way in: Claude's custom connector with the server URL, no token. */
function ConnectSection() {
  const url = useServerUrl();
  return (
    <section aria-labelledby="connect-claude">
      <Card padding="lg">
        <h2 id="connect-claude" className="text-17 font-semibold text-text">
          Add Credo to Claude
        </h2>
        <ol className="mt-4 flex flex-col gap-3.5">
          <Step n={1}>
            In Claude, open <span className="font-semibold text-text">Settings → Connectors</span>{" "}
            and add a custom connector.
          </Step>
          <Step n={2}>
            Name it Credo and paste this URL:
            <CodeBlock code={url} label="server URL" className="mt-2" />
          </Step>
          <Step n={3}>Connect, sign in to Credo and choose what Claude may do.</Step>
        </ol>
      </Card>
    </section>
  );
}

function SetupSheet({
  open,
  onOpenChange,
  token,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string | null;
}) {
  const url = useServerUrl();
  const bearer = token ?? "YOUR_TOKEN";
  const claudeCode = `claude mcp add --transport http credo ${url} \\\n  --header "Authorization: Bearer ${bearer}"`;
  const json = JSON.stringify(
    {
      mcpServers: { credo: { type: "http", url, headers: { Authorization: `Bearer ${bearer}` } } },
    },
    null,
    2,
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Claude Code and other clients">
      <Tabs defaultValue="code">
        <TabList>
          <Tab value="code">Claude Code</Tab>
          <Tab value="other">Other clients</Tab>
        </TabList>
        <TabPanel value="code" className="pt-5">
          <p className="text-15 text-text-2">
            Run this in a terminal{token ? "" : ", with your token in place of YOUR_TOKEN"}:
          </p>
          <CodeBlock code={claudeCode} label="Claude Code command" className="mt-3" />
          <p className="mt-4 text-13 text-text-2">
            Prefer signing in? Leave out the <span className="font-mono">--header</span> line,
            then run <span className="font-mono">/mcp</span> in Claude Code and authenticate
            Credo.
          </p>
        </TabPanel>
        <TabPanel value="other" className="pt-5">
          <p className="text-15 text-text-2">
            For clients that take a remote (Streamable HTTP) server with headers:
          </p>
          <CodeBlock code={json} label="client configuration" className="mt-3" />
          <p className="mt-4 text-13 text-text-2">
            Server URL <span className="font-mono break-all">{url}</span> · header{" "}
            <span className="font-mono">Authorization: Bearer &lt;token&gt;</span>. Clients with
            OAuth support can connect with the URL alone. Claude Desktop and mobile use the
            connector added in Claude.
          </p>
        </TabPanel>
      </Tabs>
    </Sheet>
  );
}

const EXAMPLES = [
  "How did my week go across all four pillars?",
  "Why did my Credo Score drop?",
  "What should I lift next session, and at what weights?",
  "I just did bench 3×5 at 185 and rows 3×10 at 135 — log it.",
  "Log a 45-minute Zone 2 ride, average heart rate 132.",
  "I had a 30 g protein shake and chicken for lunch — add the protein.",
  "Which lifts have stalled, and what should I change?",
  "Build me a two-day program with my favourite exercises.",
];

function Examples() {
  const [all, setAll] = useState(false);
  const shown = all ? EXAMPLES : EXAMPLES.slice(0, 3);
  return (
    <section>
      <SectionHeader title="Things to ask" />
      <ul className="flex flex-col gap-2">
        {shown.map((e) => (
          <li
            key={e}
            className="flex gap-3 rounded-control bg-surface-2 px-3.5 py-3 text-15 text-text"
          >
            <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-text-3" />
            <span>{e}</span>
          </li>
        ))}
      </ul>
      {all ? null : (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(true)}>
          More examples
        </Button>
      )}
    </section>
  );
}
