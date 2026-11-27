"use client";

import { ProGate, refreshBillingStatus, useCan } from "@/components/billing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ClipboardList,
  History,
  SquarePen,
  Trash2,
  WifiOff,
} from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserData } from "@/data/hooks";
import { create } from "@/data/repo";
import { dayKey, type CoachMessage } from "@/domain";
import { buildCoachContext, coachSuggestions } from "@/domain/coach";
import { useNow } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { fetchCoachStatus, streamCoach, type CoachStatus } from "./api";
import { Composer, type ComposerHandle } from "./composer";
import { CoachReply, DayDivider, ReplyError, Thinking, UserBubble } from "./message";
import { PlanSheet } from "./plan-sheet";
import {
  DEFAULT_THREAD_ID,
  deleteThread,
  setCurrentThreadId,
  useCurrentThreadId,
  useOnline,
  useThreadMessages,
  useThreads,
} from "./use-coach-data";

/** Turns of history sent with each question (the context carries the rest). */
const HISTORY_TURNS = 12;
const ASSISTANT_CHARS = 12_000;

type Live =
  | { threadId: string; status: "streaming"; text: string }
  | { threadId: string; status: "error"; message: string; retryable: boolean };

function dayLabel(ts: number, now: number): string {
  const d = dayKey(ts);
  if (d === dayKey(now)) return "Today";
  if (d === dayKey(now - 86_400_000)) return "Yesterday";
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function CoachScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState<CoachStatus | null | "loading">("loading");
  // ?q= prefills the field, ?intent=plan opens the plan flow. Read once, then removed from the URL.
  const [planOpen, setPlanOpen] = useState(() => params.get("intent") === "plan");
  const [draft, setDraft] = useState(() => (params.get("q") ?? "").slice(0, 4000));
  const handled = useRef(false);
  const canCoach = useCan("coach");
  // The server refused a message as a Pro feature: this device's plan was stale.
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void fetchCoachStatus(ac.signal).then((s) => {
      if (!ac.signal.aborted) setStatus(s);
    });
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (handled.current || (!params.get("q") && !params.get("intent"))) return;
    handled.current = true;
    router.replace("/app/coach", { scroll: false });
  }, [params, router]);

  const header = (actions?: React.ReactNode) => <CoachTopBar actions={actions} />;

  if (status === "loading") {
    return (
      <>
        {header()}
        <div className="flex flex-col gap-4" aria-busy aria-label="Loading the coach">
          <Skeleton className="h-8 w-2/3 rounded-control" />
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-14 rounded-card" />
        </div>
      </>
    );
  }

  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (status === null) {
    return (
      <>
        {header()}
        {offline ? <OfflineState /> : <UnavailableState reason="error" />}
      </>
    );
  }
  if (!status.accounts) {
    return (
      <>
        {header()}
        <UnavailableState reason="local" />
      </>
    );
  }
  if (!status.signedIn) {
    return (
      <>
        {header()}
        <SignedOutState />
      </>
    );
  }
  if (!status.available) {
    return (
      <>
        {header()}
        <UnavailableState reason="ai" />
      </>
    );
  }
  // The server's answer wins over this device's cached plan.
  if ((status.entitlement ? !status.entitlement.coach : !canCoach) || refused) {
    return (
      <>
        {header()}
        <CoachLockedState refused={refused} />
      </>
    );
  }
  return (
    <Conversation
      onRefused={() => {
        setRefused(true);
        void refreshBillingStatus();
      }}
      status={status}
      header={header}
      draft={draft}
      setDraft={setDraft}
      planOpen={planOpen}
      setPlanOpen={setPlanOpen}
    />
  );
}

function Conversation({
  status,
  header,
  draft,
  setDraft,
  planOpen,
  setPlanOpen,
  onRefused,
}: {
  status: CoachStatus;
  header: (actions?: React.ReactNode) => React.ReactNode;
  draft: string;
  setDraft: (v: string) => void;
  planOpen: boolean;
  setPlanOpen: (v: boolean) => void;
  /** The server refused with 402 (the feature is Pro). */
  onRefused: () => void;
}) {
  const { data, loading } = useUserData();
  const threadId = useCurrentThreadId();
  const messages = useThreadMessages(threadId);
  const online = useOnline();
  const [live, setLive] = useState<Live | null>(null);
  const [remaining, setRemaining] = useState<number | null>(status.quota?.coach.remaining ?? null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [composerHeight, setComposerHeight] = useState(72);
  const abort = useRef<AbortController | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const buffer = useRef("");
  const frame = useRef<number | null>(null);

  const now = useNow();
  const context = useMemo(
    () => (loading ? null : buildCoachContext(data, now, { training: true })),
    [data, loading, now],
  );
  const suggestions = useMemo(() => coachSuggestions(context), [context]);
  const firstName = data.profile?.name.trim().split(/\s+/)[0] ?? "";

  // ── auto-scroll that does not fight the user ──
  const pinned = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const scrollToEnd = useCallback((smooth = false) => {
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }, []);
  useEffect(() => {
    // Only the reader moving up unpins; content growing below never does.
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const fromBottom = document.documentElement.scrollHeight - y - window.innerHeight;
      if (fromBottom < 140) pinned.current = true;
      else if (y < lastY - 2) pinned.current = false;
      lastY = y;
      setShowJump(!pinned.current && fromBottom >= 140);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    // Follow the conversation as it grows (streaming text, action rows), while pinned.
    const el = list.current;
    const ro =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => pinned.current && scrollToEnd())
        : null;
    if (el) ro?.observe(el);
    return () => {
      window.removeEventListener("scroll", onScroll);
      ro?.disconnect();
    };
  }, [scrollToEnd]);
  const liveText = live?.status === "streaming" ? live.text : null;
  useEffect(() => {
    if (pinned.current) scrollToEnd();
  }, [messages?.length, liveText, scrollToEnd]);
  // Land at the newest message when a thread opens.
  useEffect(() => {
    if (messages !== undefined) {
      pinned.current = true;
      requestAnimationFrame(() => scrollToEnd());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, messages === undefined]);

  useEffect(() => () => abort.current?.abort(), []);

  const ask = useCallback(
    async (history: CoachMessage[]) => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      buffer.current = "";
      setLive({ threadId, status: "streaming", text: "" });
      pinned.current = true;

      const turns = history.slice(-HISTORY_TURNS).map((m) => ({
        role: m.role,
        content: m.role === "assistant" ? m.content.slice(0, ASSISTANT_CHARS) : m.content,
      }));
      const result = await streamCoach({
        messages: turns,
        context: buildCoachContext(data, Date.now(), { training: true }),
        signal: ac.signal,
        onRemaining: setRemaining,
        onDelta: (t) => {
          buffer.current += t;
          // Batch renders to one per frame.
          frame.current ??= requestAnimationFrame(() => {
            frame.current = null;
            setLive((l) => (l && l.status === "streaming" ? { ...l, text: buffer.current } : l));
          });
        },
      });
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      const text = buffer.current;
      if (result.ok || (result.code === "aborted" && text.trim())) {
        if (text.trim())
          await create("coachMessages", { threadId, role: "assistant", content: text });
        setLive(null);
      } else if (result.code === "aborted") {
        setLive(null);
      } else {
        if (result.code === "payment_required") {
          setLive(null);
          onRefused();
          return;
        }
        setLive({
          threadId,
          status: "error",
          message: result.message,
          retryable: result.retryable,
        });
        if (result.quota) setRemaining(result.quota.remaining);
      }
    },
    [data, threadId, onRefused],
  );

  const streaming = live?.status === "streaming";

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || streaming) return;
      setDraft("");
      const userMsg = await create("coachMessages", { threadId, role: "user", content });
      await ask([...(messages ?? []), userMsg]);
    },
    [ask, messages, setDraft, streaming, threadId],
  );

  const retry = useCallback(() => {
    if (!messages?.length) return;
    const lastUser = messages.map((m) => m.role).lastIndexOf("user");
    if (lastUser < 0) return;
    void ask(messages.slice(0, lastUser + 1));
  }, [ask, messages]);

  const stop = () => abort.current?.abort();

  const newConversation = () => {
    stop();
    setLive(null);
    setCurrentThreadId(crypto.randomUUID());
    setDraft("");
    composer.current?.focus();
  };

  const liveHere = live && live.threadId === threadId ? live : null;
  const last = messages?.at(-1);
  const unanswered = !liveHere && last?.role === "user";
  const empty = messages !== undefined && messages.length === 0 && !liveHere;

  const note = !online
    ? "You're offline. The coach needs a connection."
    : remaining !== null && remaining <= 10
      ? remaining === 0
        ? "You've used today's coach messages. They reset within 24 hours."
        : `${remaining} ${remaining === 1 ? "message" : "messages"} left today · stopping an answer before it starts still uses one`
      : null;

  return (
    <>
      {header(
        <>
          <IconButton
            label="Build a plan"
            icon={<ClipboardList />}
            onClick={() => setPlanOpen(true)}
          />
          <IconButton
            label="Conversations"
            icon={<History />}
            onClick={() => setHistoryOpen(true)}
          />
          <IconButton label="New conversation" icon={<SquarePen />} onClick={newConversation} />
        </>,
      )}

      <div ref={list} className="flex flex-col gap-6" style={{ paddingBottom: composerHeight + 8 }}>
        {messages === undefined ? (
          <Skeleton className="h-24 rounded-card" />
        ) : empty ? (
          <Welcome
            name={firstName}
            suggestions={suggestions}
            onPick={(s) => (s.key === "plan" ? setPlanOpen(true) : void send(s.prompt))}
            onPlan={() => setPlanOpen(true)}
            disabled={!online || remaining === 0}
          />
        ) : (
          <ol className="flex flex-col gap-6" aria-label="Conversation">
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const showDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
              return (
                <li key={m.id} className="flex flex-col gap-6">
                  {showDay ? <DayDivider label={dayLabel(m.createdAt, now)} /> : null}
                  {m.role === "user" ? (
                    <UserBubble text={m.content} />
                  ) : (
                    <CoachReply
                      text={m.content}
                      onRetry={i === messages.length - 1 && !streaming ? retry : undefined}
                    />
                  )}
                </li>
              );
            })}
            {liveHere?.status === "streaming" ? (
              <li>
                {liveHere.text ? <CoachReply text={liveHere.text} streaming /> : <Thinking />}
              </li>
            ) : null}
            {liveHere?.status === "error" ? (
              <li>
                <ReplyError
                  message={liveHere.message}
                  retryable={liveHere.retryable && online}
                  onRetry={retry}
                />
              </li>
            ) : null}
            {unanswered ? (
              <li>
                <ReplyError
                  message="No answer to this one yet."
                  retryable={online}
                  onRetry={retry}
                />
              </li>
            ) : null}
          </ol>
        )}
      </div>

      {showJump && !empty ? (
        <button
          type="button"
          onClick={() => {
            pinned.current = true;
            scrollToEnd(true);
          }}
          aria-label="Jump to latest"
          className="fixed left-1/2 z-30 flex size-10 -translate-x-1/2 items-center justify-center rounded-full border border-border bg-surface text-text shadow-float lg:left-[calc(50%+8rem)]"
          style={{
            bottom: `calc(var(--tabbar-h) + var(--safe-bottom) + ${composerHeight + 12}px)`,
          }}
        >
          <ArrowDown aria-hidden className="size-[18px]" />
        </button>
      ) : null}

      <Composer
        ref={composer}
        value={draft}
        onChange={setDraft}
        onSend={() => void send(draft)}
        onStop={stop}
        streaming={streaming}
        disabled={!online || remaining === 0}
        note={note}
        onHeight={setComposerHeight}
      />

      <HistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        current={threadId}
        onOpen={(id) => {
          stop();
          setLive(null);
          setCurrentThreadId(id);
          setHistoryOpen(false);
        }}
        onNew={() => {
          newConversation();
          setHistoryOpen(false);
        }}
      />
      <PlanSheet open={planOpen} onOpenChange={setPlanOpen} />
    </>
  );
}

function Welcome({
  name,
  suggestions,
  onPick,
  onPlan,
  disabled,
}: {
  name: string;
  suggestions: ReturnType<typeof coachSuggestions>;
  onPick: (s: ReturnType<typeof coachSuggestions>[number]) => void;
  onPlan: () => void;
  disabled: boolean;
}) {
  const asks = suggestions.filter((s) => s.key !== "plan").slice(0, 3);
  return (
    <section className="flex flex-col gap-7 pt-2 animate-rise" aria-labelledby="coach-welcome">
      <div>
        <h2
          id="coach-welcome"
          className="font-display display-tight text-44 text-balance text-text"
        >
          {name ? `What are we working on, ${name}?` : "What are we working on?"}
        </h2>
        <p className="mt-3 max-w-prose text-15 text-text-2">
          Ask about your training. Every answer starts from your own numbers — scores, lifts,
          sessions, cardio and protein.
        </p>
      </div>
      <ul className="flex flex-col gap-2" aria-label="Suggestions">
        {asks.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(s)}
              className="group flex min-h-13 w-full items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 text-left transition-colors duration-150 hover:bg-surface-2 active:bg-surface-2 disabled:opacity-50"
            >
              <span className="min-w-0 flex-1 text-15 text-text">{s.label}</span>
              <ArrowUpRight
                aria-hidden
                className="size-4 shrink-0 text-text-3 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onPlan}
        disabled={disabled}
        className="flex items-center gap-4 rounded-card bg-surface-2 px-4 py-4 text-left transition-colors duration-150 hover:bg-border/60 disabled:opacity-50"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface">
          <ClipboardList aria-hidden className="size-5 text-text" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-15 font-semibold text-text">Build a plan with the coach</span>
          <span className="mt-0.5 block text-13 text-text-2">
            A week around your days, gym and favourites.
          </span>
        </span>
      </button>
    </section>
  );
}

function HistorySheet({
  open,
  onOpenChange,
  current,
  onOpen,
  onNew,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const threads = useThreads();
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title="Conversations"
        footer={
          <Button
            variant="secondary"
            size="lg"
            block
            leadingIcon={<SquarePen aria-hidden />}
            onClick={onNew}
          >
            New conversation
          </Button>
        }
      >
        {threads === undefined ? (
          <Skeleton className="h-16 rounded-card" />
        ) : threads.length === 0 ? (
          <p className="py-6 text-15 text-text-2">
            No conversations yet. Ask the coach anything to start one.
          </p>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {threads.map((t) => (
              <li key={t.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpen(t.id)}
                  aria-current={t.id === current ? "true" : undefined}
                  className={cn(
                    "flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-control px-2 py-2 text-left transition-colors duration-150 hover:bg-surface-2",
                    t.id === current && "bg-surface-2",
                  )}
                >
                  <span className="truncate text-15 text-text">{t.title}</span>
                  <span className="mt-0.5 text-13 text-text-3">
                    {new Date(t.updatedAt).toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · {t.count} {t.count === 1 ? "message" : "messages"}
                  </span>
                </button>
                <IconButton
                  label={`Delete “${t.title}”`}
                  icon={<Trash2 />}
                  variant="ghost"
                  className="text-text-3"
                  onClick={() => setConfirm(t.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this conversation?"
        description="It's removed from all your devices."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!confirm) return;
          await deleteThread(confirm);
          if (confirm === current)
            setCurrentThreadId(
              DEFAULT_THREAD_ID === confirm ? crypto.randomUUID() : DEFAULT_THREAD_ID,
            );
          setConfirm(null);
        }}
      />
    </>
  );
}

/**
 * A chat keeps its controls in reach: a slim bar that stays at the top while the conversation
 * scrolls (hairline and blur once content passes under it).
 */
function CoachTopBar({ actions }: { actions?: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header
      className={cn(
        "sticky top-0 z-30 -mx-gutter mb-4 px-gutter pt-safe transition-[background-color,border-color] duration-200 lg:-mx-8 lg:px-8",
        "border-b",
        scrolled
          ? "border-border bg-bg/88 backdrop-blur-xl backdrop-saturate-150"
          : "border-transparent",
      )}
    >
      <div className="flex h-14 items-center gap-1">
        <IconButton label="Today" icon={<ChevronLeft />} href="/app" className="-ml-2.5" />
        <h1 className="min-w-0 flex-1 truncate font-display display-tight text-30 leading-none text-text">
          Coach
        </h1>
        {actions ? <div className="-mr-2 flex shrink-0 items-center gap-0.5">{actions}</div> : null}
      </div>
    </header>
  );
}

// ───────────────────────────── states ─────────────────────────────

/** Free (after the trial): what the coach does, softened, with one way to Pro. */
function CoachLockedState({ refused }: { refused: boolean }) {
  return (
    <ProGate
      feature="coach"
      locked={refused}
      align="top"
      minHeight={420}
      title="A coach that knows your numbers"
      description="Ask why a lift stalled or how to fit Zone 2 around your sessions. Answers come from your own training data."
      preview={<CoachValue />}
    />
  );
}

function CoachValue() {
  return (
    <ul className="flex flex-col gap-3 pt-40 text-15 text-text-2">
      {[
        "Specific answers from your own training history",
        "Plans built around your days, gym and favourite exercises",
        "Conversations saved and synced across your devices",
      ].map((t) => (
        <li key={t} className="flex gap-3">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-text-3" />
          {t}
        </li>
      ))}
    </ul>
  );
}

function SignedOutState() {
  return (
    <section className="flex flex-col gap-7 animate-rise" aria-labelledby="coach-signed-out">
      <div>
        <CredoMark size={40} />
        <h2
          id="coach-signed-out"
          className="mt-5 font-display display-tight text-44 text-balance text-text"
        >
          A coach that knows your numbers
        </h2>
        <p className="mt-3 max-w-prose text-15 text-text-2">
          Ask why a lift has stalled, how to fit Zone 2 around your sessions, or what to change this
          week. The coach reads your scores, lifts, cardio and protein before it answers, and can
          build you a plan.
        </p>
      </div>
      <ul className="flex flex-col gap-3 text-15 text-text-2">
        {[
          "Specific answers from your own training history",
          "Plans built around your days, gym and favourite exercises",
          "Conversations saved and synced across your devices",
        ].map((t) => (
          <li key={t} className="flex gap-3">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-text-3" />
            {t}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button href="/signup" variant="ember" size="lg">
          Create a free account
        </Button>
        <Button href="/login" variant="secondary" size="lg">
          Sign in
        </Button>
      </div>
      <p className="text-13 text-text-3">
        The coach needs an account so your conversations stay private to you.
      </p>
    </section>
  );
}

function UnavailableState({ reason }: { reason: "local" | "ai" | "error" }) {
  const copy = {
    local: {
      title: "The coach isn't available here",
      body: "This copy of Credo runs in local mode, without accounts, so the coach can't run. Everything else works on this device.",
    },
    ai: {
      title: "The coach isn't set up on this server",
      body: "This server has no AI connection configured. Logging, scores, plans from Credo's training engine and everything else work as usual.",
    },
    error: {
      title: "Couldn't reach the coach",
      body: "Credo couldn't check whether the coach is available. Try again in a moment.",
    },
  }[reason];
  return (
    <Card padding="lg">
      <CredoMark size={28} />
      <h2 className="mt-4 text-17 font-semibold text-text">{copy.title}</h2>
      <p className="mt-1.5 text-15 text-text-2">{copy.body}</p>
      {reason === "error" ? (
        <Button variant="secondary" className="mt-5" onClick={() => window.location.reload()}>
          Try again
        </Button>
      ) : (
        <Button variant="secondary" className="mt-5" href="/app/train/programs">
          Browse programs
        </Button>
      )}
    </Card>
  );
}

function OfflineState() {
  return (
    <Card padding="lg">
      <WifiOff aria-hidden className="size-6 text-text-2" />
      <h2 className="mt-3 text-17 font-semibold text-text">You&rsquo;re offline</h2>
      <p className="mt-1.5 text-15 text-text-2">
        The coach needs a connection. Your training log works offline as usual; come back when
        you&rsquo;re online.
      </p>
    </Card>
  );
}
