/**
 * First-party usage counts: the shared vocabulary and the browser helper. No cookies, no ids, no
 * training content; the server keeps daily totals only. Every event is described in
 * `docs/GROWTH.md`, and the promise to people is on the privacy page ("How we count usage").
 *
 *   countOnce("plan_viewed")   // at most once per browser; silent when offline or opted out
 */

/** Everything a browser may report. The server refuses any other name. */
export const GROWTH_EVENTS = [
  "landing_viewed",
  "tool_started",
  "tool_completed",
  "app_opened",
  "onboarding_started",
  "onboarding_completed",
  "first_workout_completed",
  "plan_viewed",
  "checkout_started",
  "account_prompt_shown",
  "account_prompt_accepted",
  "share_card_shared",
] as const;

export type GrowthEvent = (typeof GROWTH_EVENTS)[number];

export const GROWTH_SOURCES = [
  "direct",
  "google",
  "bing",
  "reddit",
  "youtube",
  "x",
  "instagram",
  "tiktok",
  "substack",
  "hackernews",
  "producthunt",
  "claude",
  "chatgpt",
  "podcast",
  "newsletter",
  "partner",
  "referral",
  "email",
  "other",
] as const;

export type GrowthSource = (typeof GROWTH_SOURCES)[number];

/** First pages that are not a blog post (a post is counted under its slug). */
export const GROWTH_LANDINGS = ["home", "blog", "fitness-test", "share", "app", "other"] as const;

/** Other names people put in `utm_source`. */
const ALIASES = new Map<string, GrowthSource>([
  ["twitter", "x"],
  ["ig", "instagram"],
  ["yt", "youtube"],
  ["hn", "hackernews"],
  ["hacker-news", "hackernews"],
  ["ph", "producthunt"],
  ["product-hunt", "producthunt"],
  ["openai", "chatgpt"],
  ["anthropic", "claude"],
  ["gmail", "email"],
  ["mail", "email"],
]);

/** Sites by host, subdomains included. Mail hosts come before the search engines they sit under. */
const HOSTS: [host: string, source: GrowthSource][] = [
  ["mail.google.com", "email"],
  ["com.google.android.gm", "email"],
  ["outlook.live.com", "email"],
  ["outlook.office.com", "email"],
  ["mail.yahoo.com", "email"],
  ["mail.proton.me", "email"],
  ["com.google.android.googlequicksearchbox", "google"],
  ["bing.com", "bing"],
  ["reddit.com", "reddit"],
  ["redd.it", "reddit"],
  ["com.reddit.frontpage", "reddit"],
  ["youtube.com", "youtube"],
  ["youtu.be", "youtube"],
  ["x.com", "x"],
  ["twitter.com", "x"],
  ["t.co", "x"],
  ["instagram.com", "instagram"],
  ["tiktok.com", "tiktok"],
  ["substack.com", "substack"],
  ["news.ycombinator.com", "hackernews"],
  ["producthunt.com", "producthunt"],
  ["claude.ai", "claude"],
  ["claude.com", "claude"],
  ["chatgpt.com", "chatgpt"],
  ["chat.openai.com", "chatgpt"],
  ["podcasts.apple.com", "podcast"],
  ["open.spotify.com", "podcast"],
  ["overcast.fm", "podcast"],
  ["pca.st", "podcast"],
];

/** google.com, google.co.uk, www.google.de, … */
const GOOGLE_HOST = /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/;

/**
 * Any `utm_source`, referrer URL or host as one of `GROWTH_SOURCES`: nothing is `direct`, a site
 * we have no name for is `referral`, any other word is `other`.
 */
export function normalizeSource(raw: string | null | undefined): GrowthSource {
  const v = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z-]+:\/\//, "")
    .replace(/[/?#:].*$/, "");
  if (!v) return "direct";
  const known = GROWTH_SOURCES.find((s) => s === v) ?? ALIASES.get(v);
  if (known) return known;
  if (!v.includes(".")) return "other";
  const site = HOSTS.find(([host]) => v === host || v.endsWith(`.${host}`));
  if (site) return site[1];
  return GOOGLE_HOST.test(v) ? "google" : "referral";
}

/** Where a first visit came from: `utm_source` when there is one, else the referring site. */
export function sourceOf(visit: { search: string; referrer: string; host: string }): GrowthSource {
  const utm = new URLSearchParams(visit.search).get("utm_source")?.trim();
  if (utm) return normalizeSource(utm);
  try {
    if (new URL(visit.referrer).host === visit.host) return "direct";
  } catch {
    return "direct"; // No referrer.
  }
  return normalizeSource(visit.referrer);
}

/** The first page as a landing name; a blog post is its slug (the server checks it is a real one). */
export function landingOf(pathname: string): string {
  const [first, second] = pathname.split("/").filter(Boolean);
  if (!first) return "home";
  if (first === "blog") return second ?? "blog";
  if (first === "s") return "share";
  return first === "fitness-test" || first === "app" ? first : "other";
}

// ───────────────────────────── browser ─────────────────────────────

const STORAGE_KEY = "credo-growth";

interface FirstTouch {
  source: GrowthSource;
  landing: string;
  /** Events this browser has already sent. */
  sent: string[];
}

/** One attempt per event per page load, so a failing request is never retried in a loop. */
const tried = new Set<GrowthEvent>();

/** Do Not Track or Global Privacy Control: nothing is sent or remembered. */
function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

function save(touch: FirstTouch): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(touch));
}

function stored(): FirstTouch | null {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<FirstTouch>;
    if (typeof v.landing !== "string" || !Array.isArray(v.sent)) return null;
    return { source: normalizeSource(v.source), landing: v.landing, sent: v.sent };
  } catch {
    return null;
  }
}

/** The first visit, remembered from this page when there is none yet. */
function firstTouch(): FirstTouch {
  const known = stored();
  if (known) return known;
  const { search, host, pathname } = window.location;
  const touch: FirstTouch = {
    source: sourceOf({ search, host, referrer: document.referrer }),
    landing: landingOf(pathname),
    sent: [],
  };
  save(touch);
  return touch;
}

/** The request failed: let a later visit try again. */
function forget(event: GrowthEvent): void {
  try {
    const touch = stored();
    if (touch) save({ ...touch, sent: touch.sent.filter((e) => e !== event) });
  } catch {
    // Storage went away: nothing to undo.
  }
}

/**
 * Count `event` for this browser, at most once ever. Safe to call anywhere, any number of times:
 * it never throws, and does nothing on the server, offline (a later call counts), without
 * storage (once could not be kept), or when the browser asks not to be tracked. Sent without
 * cookies, and `keepalive` lets it outlive a navigation.
 */
export function countOnce(event: GrowthEvent): void {
  if (typeof window === "undefined") return;
  try {
    if (optedOut()) return;
    const { source, landing, sent } = firstTouch();
    if (navigator.onLine === false || tried.has(event) || sent.includes(event)) return;
    tried.add(event);
    save({ source, landing, sent: [...sent, event] });
    fetch("/api/growth/event", {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, source, landing }),
    }).then(
      (res) => {
        if (!res.ok) forget(event);
      },
      () => forget(event),
    );
  } catch {
    // Storage blocked or no fetch: not worth a count.
  }
}

/** Test hook: a new page load. */
export function resetGrowthForTests(): void {
  tried.clear();
}
