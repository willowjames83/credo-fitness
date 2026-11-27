"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  CircleAlert,
  CloudOff,
  HardDrive,
  LogOut,
  RefreshCw,
  ShieldCheck,
  CloudCheck,
  Trash2,
  WifiOff,
} from "lucide-react";
import { PasswordField } from "@/app/(auth)/password-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SectionHeader } from "@/components/ui/section-header";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import {
  changePassword,
  deleteAccountRequest,
  getSession,
  passwordProblem,
  signOutRequest,
  type AuthUser,
} from "@/data/sync/auth-client";
import {
  notifyAccountDeleted,
  notifySignedIn,
  notifySignedOut,
  syncNow,
  useSyncStatus,
  type SyncStatus,
} from "@/data/sync";
import { useFeatures } from "@/lib/features";
import { cn } from "@/lib/cn";
import { AccountConflictDialog } from "./conflict-dialog";

type SessionState = { loading: true } | { loading: false; user: AuthUser | null; error: string | null };

export function AccountScreen() {
  const features = useFeatures();
  const status = useSyncStatus();
  const [session, setSession] = useState<SessionState>({ loading: true });

  const refreshSession = useCallback(
    () =>
      getSession().then((r) =>
        setSession(r.ok ? { loading: false, user: r.user, error: null } : { loading: false, user: null, error: r.error }),
      ),
    [],
  );

  useEffect(() => {
    if (!features.accounts) return;
    let live = true;
    getSession().then((r) => {
      if (live) setSession(r.ok ? { loading: false, user: r.user, error: null } : { loading: false, user: null, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [features.accounts]);

  if (features.loading) return <LoadingState />;
  if (!features.accounts) return <AccountsDisabled />;
  if (session.loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-8 pb-8">
      {status.conflict ? (
        <AccountConflictDialog session={status.conflict} onResolved={() => void refreshSession()} />
      ) : null}
      {session.user ? (
        <SignedIn user={session.user} status={status} onSignedOut={refreshSession} />
      ) : (
        <SignedOut status={status} sessionError={session.error} />
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-4" aria-busy aria-label="Loading account">
      <Skeleton className="h-24 rounded-card" />
      <Skeleton className="h-40 rounded-card" />
    </div>
  );
}

function AccountsDisabled() {
  return (
    <Card padding="lg">
      <CloudOff aria-hidden className="size-6 text-text-2" />
      <h2 className="mt-3 text-17 font-semibold">Accounts aren&rsquo;t available on this server</h2>
      <p className="mt-1.5 text-15 text-text-2">
        Credo is running in local mode: everything you log is saved on this device and works offline, but there is no
        sign-in or sync. To keep a copy elsewhere, export your data.
      </p>
      <Button href="/app/you/data" variant="secondary" className="mt-5">
        Export your data
      </Button>
    </Card>
  );
}

// ───────────────────────────── signed out ─────────────────────────────

function Benefit({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text [&_svg]:size-[18px]">
        {icon}
      </span>
      <div className="min-w-0 pt-1">
        <p className="text-15 font-semibold text-text">{title}</p>
        <p className="mt-0.5 text-15 text-text-2">{children}</p>
      </div>
    </li>
  );
}

function SignedOut({ status, sessionError }: { status: SyncStatus; sessionError: string | null }) {
  return (
    <>
      <section aria-labelledby="why-account">
        <h2 id="why-account" className="font-display display-tight text-30 text-text">
          Your training, on every device
        </h2>
        <p className="mt-2 text-15 text-text-2">
          Credo works fully without an account. Signing in adds two things:
        </p>
        <ul className="mt-6 flex flex-col gap-5">
          <Benefit icon={<RefreshCw />} title="Sync across devices">
            Log a set on your phone, review the week on your laptop. Changes merge automatically.
          </Benefit>
          <Benefit icon={<ShieldCheck />} title="A backup you don&rsquo;t think about">
            Your history survives a lost, broken or reset phone.
          </Benefit>
          <Benefit icon={<HardDrive />} title="Still local first">
            Everything keeps working offline in the gym. What you&rsquo;ve logged here comes with you when you sign up.
          </Benefit>
        </ul>
        <div className="mt-8 flex flex-col gap-2.5 sm:flex-row">
          <Button href="/signup" variant="ember" size="lg" className="sm:flex-1">
            Create an account
          </Button>
          <Button href="/login" variant="secondary" size="lg" className="sm:flex-1">
            Sign in
          </Button>
        </div>
      </section>
      {status.account?.email ? (
        <p className="rounded-control bg-surface-2 px-3.5 py-3 text-13 text-text-2">
          The data on this device was last synced with <span className="font-semibold text-text">{status.account.email}</span>
          {status.lastSyncedAt ? ` (${relativeTime(status.lastSyncedAt)})` : ""}. Sign in with that account to keep syncing.
        </p>
      ) : null}
      {sessionError ? (
        <p role="alert" className="text-13 text-danger-ink">
          {sessionError}
        </p>
      ) : null}
    </>
  );
}

// ───────────────────────────── signed in ─────────────────────────────

function SignedIn({
  user,
  status,
  onSignedOut,
}: {
  user: AuthUser;
  status: SyncStatus;
  onSignedOut: () => Promise<void>;
}) {
  // The session exists but this tab's engine doesn't know (signed in elsewhere, or a reload):
  // hand it over so sync resumes (or the conflict choice appears).
  const engineSignedOut = status.state === "signed_out";
  const hasConflict = status.conflict !== null;
  useEffect(() => {
    if (engineSignedOut && !hasConflict) void notifySignedIn({ userId: user.id, email: user.email });
  }, [user.id, user.email, engineSignedOut, hasConflict]);

  return (
    <>
      <Card padding="lg">
        <p className="label-caps text-text-3">Signed in as</p>
        <p className="mt-1.5 truncate text-17 font-semibold text-text" title={user.email}>
          {user.email}
        </p>
      </Card>

      <SyncSection status={status} />
      <ChangePasswordSection />
      <SignOutSection pending={status.pending} onSignedOut={onSignedOut} />
      <DeleteAccountSection email={user.email} onDeleted={onSignedOut} />
    </>
  );
}

function SyncSection({ status }: { status: SyncStatus }) {
  const [busy, setBusy] = useState(false);
  const syncing = busy || status.state === "syncing";
  const summary = describeSync(status);

  async function run() {
    setBusy(true);
    try {
      await syncNow();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="sync-heading">
      <SectionHeader title="Sync" as="h2" />
      <Card padding="lg">
        <div className="flex items-start gap-3.5" aria-live="polite">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-[18px]",
              summary.tone === "danger" ? "bg-danger-tint text-danger-ink" : "bg-surface-2 text-text",
            )}
          >
            {syncing ? <Spinner size={18} label={null} /> : summary.icon}
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h3 id="sync-heading" className="text-15 font-semibold text-text">
              {syncing ? "Syncing…" : summary.title}
            </h3>
            <p className="mt-0.5 text-15 text-text-2">{summary.detail}</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-control bg-surface-2 px-3.5 py-3">
            <dt className="label-caps text-text-3">Last synced</dt>
            <dd className="mt-1 text-15 font-semibold text-text">
              {status.lastSyncedAt ? relativeTime(status.lastSyncedAt) : "Not yet"}
            </dd>
          </div>
          <div className="rounded-control bg-surface-2 px-3.5 py-3">
            <dt className="label-caps text-text-3">Waiting to sync</dt>
            <dd className="mt-1 font-mono text-15 font-semibold text-text">
              {status.pending}
              <span className="ml-1 font-sans font-normal text-text-2">{status.pending === 1 ? "change" : "changes"}</span>
            </dd>
          </div>
        </dl>

        {status.rejected > 0 ? (
          <p className="mt-3 flex gap-2 text-13 text-warning-ink">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {status.rejected} {status.rejected === 1 ? "record" : "records"} couldn&rsquo;t be synced because{" "}
            {status.rejected === 1 ? "it looks" : "they look"} damaged. {status.rejected === 1 ? "It stays" : "They stay"} on
            this device; editing {status.rejected === 1 ? "it" : "them"} retries.
          </p>
        ) : null}

        <Button
          variant="secondary"
          block
          className="mt-5"
          leadingIcon={<RefreshCw />}
          loading={syncing}
          disabled={status.state === "offline"}
          onClick={run}
        >
          Sync now
        </Button>
      </Card>
    </section>
  );
}

function describeSync(status: SyncStatus): { title: string; detail: string; icon: ReactNode; tone: "neutral" | "danger" } {
  switch (status.state) {
    case "offline":
      return {
        title: "Offline",
        detail: "Changes are saved on this device and will sync when you're back online.",
        icon: <WifiOff />,
        tone: "neutral",
      };
    case "error":
      return {
        title: status.error?.code === "account_mismatch" ? "Sync paused" : "Couldn't sync",
        detail:
          status.error?.code === "account_mismatch"
            ? (status.error.message ?? "")
            : `${status.error?.message ?? "Something went wrong."} Credo will retry automatically.`,
        icon: <CircleAlert />,
        tone: "danger",
      };
    case "signed_out":
    case "disabled":
      return { title: "Not syncing", detail: "Sign in to sync this device.", icon: <CloudOff />, tone: "neutral" };
    default:
      return {
        title: status.pending > 0 ? "Changes waiting" : "Up to date",
        detail:
          status.pending > 0
            ? "Recent changes will sync in a moment."
            : "Everything on this device is backed up to your account.",
        icon: <CloudCheck />,
        tone: "neutral",
      };
  }
}

function ChangePasswordSection() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const nextProblem = submitted || next ? passwordProblem(next) : null;
  const sameProblem = submitted && next && next === current ? "Choose a password different from the current one." : null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    setDone(false);
    if (!current || passwordProblem(next) || next === current) return;
    setBusy(true);
    const r = await changePassword(current, next);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setCurrent("");
    setNext("");
    setSubmitted(false);
    setDone(true);
    toast({ title: "Password updated", type: "success" });
  }

  return (
    <section aria-labelledby="password-heading">
      <SectionHeader title="Change password" as="h2" />
      <Card padding="lg">
        <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
          <h3 id="password-heading" className="sr-only">
            Change password
          </h3>
          {error ? (
            <p role="alert" className="flex gap-2 rounded-control bg-danger-tint px-3.5 py-3 text-15 text-danger-ink">
              <CircleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0" />
              {error}
            </p>
          ) : null}
          {done ? (
            <p role="status" className="rounded-control bg-success-tint px-3.5 py-3 text-15 text-success-ink">
              Password updated. Other devices were signed out.
            </p>
          ) : null}
          <PasswordField
            label="Current password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            error={submitted && !current ? "Enter your current password." : null}
            disabled={busy}
            maxLength={128}
          />
          <PasswordField
            label="New password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            error={nextProblem ?? sameProblem}
            hint="At least 8 characters. Other devices will be signed out."
            disabled={busy}
            maxLength={128}
          />
          <Button type="submit" variant="primary" loading={busy} className="self-start">
            Update password
          </Button>
        </form>
      </Card>
    </section>
  );
}

function SignOutSection({ pending, onSignedOut }: { pending: number; onSignedOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false);

  async function signOut() {
    const r = await signOutRequest();
    if (!r.ok) {
      toast({ title: r.error, type: "error" });
      return;
    }
    // Drop the signed-in view first, then stop the engine.
    await onSignedOut();
    await notifySignedOut();
    toast("Signed out. Your data is still on this device.");
  }

  return (
    <section aria-labelledby="signout-heading">
      <SectionHeader title="Sign out" as="h2" />
      <Card padding="lg">
        <h3 id="signout-heading" className="sr-only">
          Sign out
        </h3>
        <p className="text-15 text-text-2">
          Signing out keeps everything on this device, and Credo keeps working offline. This device just stops syncing
          until you sign in again.
        </p>
        <Button variant="secondary" className="mt-4" leadingIcon={<LogOut />} onClick={() => setOpen(true)}>
          Sign out
        </Button>
      </Card>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Sign out?"
        description={
          pending > 0
            ? `${pending} recent ${pending === 1 ? "change hasn't" : "changes haven't"} synced yet. ${pending === 1 ? "It stays" : "They stay"} on this device and will sync next time you sign in.`
            : "Your data stays on this device. It stops syncing until you sign in again."
        }
        confirmLabel="Sign out"
        onConfirm={signOut}
      />
    </section>
  );
}

function DeleteAccountSection({ email, onDeleted }: { email: string; onDeleted: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [wipeLocal, setWipeLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = typed.trim() === "DELETE";

  function reset(nextOpen: boolean) {
    if (busy) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setPassword("");
      setTyped("");
      setWipeLocal(false);
      setError(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || !password || busy) return;
    setBusy(true);
    setError(null);
    const r = await deleteAccountRequest(password);
    if (!r.ok) {
      setBusy(false);
      setError(r.error);
      return;
    }
    setBusy(false);
    setOpen(false);
    await onDeleted();
    await notifyAccountDeleted({ wipeLocal });
    toast({
      title: "Account deleted",
      description: wipeLocal ? "This device was cleared too." : "Your data is still on this device.",
      type: "success",
    });
  }

  return (
    <section aria-labelledby="delete-heading">
      <SectionHeader title="Delete account" as="h2" />
      <Card padding="lg">
        <h3 id="delete-heading" className="sr-only">
          Delete account
        </h3>
        <p className="text-15 text-text-2">
          Permanently deletes your account and everything stored on the server. The data on this device stays unless you
          choose to remove it too.
        </p>
        <Button variant="secondary" className="mt-4 text-danger-ink" leadingIcon={<Trash2 />} onClick={() => reset(true)}>
          Delete account…
        </Button>
      </Card>

      <Sheet
        open={open}
        onOpenChange={reset}
        dismissible={!busy}
        title="Delete your account"
        description={email}
      >
        <form id="delete-account-form" className="flex flex-col gap-4 pb-2" noValidate onSubmit={onSubmit}>
          <div className="flex items-center gap-2">
            <Badge tone="danger">Can&rsquo;t be undone</Badge>
          </div>
          <p className="text-15 text-text-2">
            Your account, your synced history and your sessions on every device are deleted from the server right away.
          </p>
          <Checkbox
            checked={wipeLocal}
            onCheckedChange={setWipeLocal}
            label="Also delete the data on this device"
            description="Leave this off to keep using Credo here without an account."
          />
          {error ? (
            <p role="alert" className="flex gap-2 rounded-control bg-danger-tint px-3.5 py-3 text-15 text-danger-ink">
              <CircleAlert aria-hidden className="mt-0.5 size-[18px] shrink-0" />
              {error}
            </p>
          ) : null}
          <PasswordField
            label="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            maxLength={128}
          />
          <TextField
            label={
              <>
                Type <span className="font-mono text-text">DELETE</span> to confirm
              </>
            }
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            maxLength={16}
          />
          <Button type="submit" variant="danger" size="lg" block loading={busy} disabled={!confirmed || !password}>
            Delete account
          </Button>
        </form>
      </Sheet>
    </section>
  );
}

// ───────────────────────────── helpers ─────────────────────────────

const rtf = typeof Intl !== "undefined" ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }) : null;

function relativeTime(at: number, now = Date.now()): string {
  const s = Math.round((at - now) / 1000);
  const abs = Math.abs(s);
  if (abs < 45) return "just now";
  if (!rtf) return new Date(at).toLocaleString();
  if (abs < 3_600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(s / 3_600), "hour");
  return rtf.format(Math.round(s / 86_400), "day");
}
