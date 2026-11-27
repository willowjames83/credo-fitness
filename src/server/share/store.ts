import { createHash } from "node:crypto";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { isShareCode, shareCodeFrom, type ShareSnapshot } from "@/domain/coach";
import { requireDb, type Database } from "../db";
import { shares } from "../db/schema";
import { clientIp } from "../ip";
import { checkRateLimit } from "../rate-limit";
import { shareSnapshotSchema } from "./schema";

/**
 * Public share links. Owners are taken from the session by the routes; every write here is
 * scoped by `userId`. Reads for the public page go through `getPublicShare`, which hides revoked
 * links and re-validates the stored snapshot before it is rendered.
 */

/** Live links one user may hold at once. */
export const MAX_ACTIVE_SHARES = 200;

export interface PublicShare {
  code: string;
  snapshot: ShareSnapshot;
  createdAt: number;
  viewCount: number;
}

export interface OwnedShare {
  code: string;
  kind: ShareSnapshot["kind"];
  title: string;
  createdAt: number;
  viewCount: number;
}

export class ShareLimitError extends Error {
  constructor() {
    super("too many active share links");
    this.name = "ShareLimitError";
  }
}

export function newShareCode(): string {
  return shareCodeFrom((bytes) => crypto.getRandomValues(bytes));
}

export async function createShare(
  userId: string,
  snapshot: ShareSnapshot,
  now = Date.now(),
  db: Database = requireDb(),
): Promise<{ code: string }> {
  const [active] = await db
    .select({ n: count() })
    .from(shares)
    .where(and(eq(shares.userId, userId), isNull(shares.revokedAt)));
  if (Number(active?.n ?? 0) >= MAX_ACTIVE_SHARES) throw new ShareLimitError();
  for (let i = 0; i < 5; i++) {
    const code = newShareCode();
    const rows = await db
      .insert(shares)
      .values({ code, userId, kind: snapshot.kind, data: snapshot as unknown as Record<string, unknown>, createdAt: now })
      .onConflictDoNothing()
      .returning({ code: shares.code });
    if (rows.length > 0) return { code };
  }
  throw new Error("could not allocate a share code");
}

export async function getPublicShare(code: string, db: Database = requireDb()): Promise<PublicShare | null> {
  if (!isShareCode(code)) return null;
  const [row] = await db
    .select()
    .from(shares)
    .where(and(eq(shares.code, code), isNull(shares.revokedAt)))
    .limit(1);
  if (!row) return null;
  const parsed = shareSnapshotSchema.safeParse(row.data);
  if (!parsed.success) return null;
  return { code: row.code, snapshot: parsed.data, createdAt: Number(row.createdAt), viewCount: row.viewCount };
}

export async function listShares(userId: string, db: Database = requireDb()): Promise<OwnedShare[]> {
  const rows = await db
    .select()
    .from(shares)
    .where(and(eq(shares.userId, userId), isNull(shares.revokedAt)))
    .orderBy(desc(shares.createdAt))
    .limit(MAX_ACTIVE_SHARES);
  return rows.map((r) => ({
    code: r.code,
    kind: r.kind as ShareSnapshot["kind"],
    title: typeof r.data.name === "string" ? r.data.name : "Shared link",
    createdAt: Number(r.createdAt),
    viewCount: r.viewCount,
  }));
}

/** Revoke one of the user's links. False when it does not exist, is someone else's, or is already revoked. */
export async function revokeShare(userId: string, code: string, now = Date.now(), db: Database = requireDb()): Promise<boolean> {
  if (!isShareCode(code)) return false;
  const rows = await db
    .update(shares)
    .set({ revokedAt: now })
    .where(and(eq(shares.code, code), eq(shares.userId, userId), isNull(shares.revokedAt)))
    .returning({ code: shares.code });
  return rows.length > 0;
}

/** One viewer counts at most once per link in this window. */
export const VIEW_DEDUPE_MS = 6 * 3_600_000;

/** The current request's viewer (hashed client IP), when called during a request. */
async function requestViewer(): Promise<string | null> {
  try {
    const { headers } = await import("next/headers");
    const ip = clientIp(new Headers(await headers()));
    return ip === "unknown" ? null : ip;
  } catch {
    return null; // Not inside a request (scripts, tests).
  }
}

/**
 * Count one view of a live link. A viewer (by default the request's client IP, hashed before it
 * is stored) counts once per link per `VIEW_DEDUPE_MS`, so reloading or a script cannot inflate
 * the count. Pass `viewer: null` to skip de-duplication.
 */
export async function recordView(
  code: string,
  viewer?: string | null,
  db: Database = requireDb(),
): Promise<void> {
  if (!isShareCode(code)) return;
  const who = viewer === undefined ? await requestViewer() : viewer;
  if (who) {
    const key = createHash("sha256").update(`${code}:${who}`).digest("base64url").slice(0, 32);
    const seen = await checkRateLimit(`share-view:${key}`, { windowMs: VIEW_DEDUPE_MS, max: 1 }, Date.now(), db);
    if (!seen.allowed) return;
  }
  await db
    .update(shares)
    .set({ viewCount: sql`${shares.viewCount} + 1` })
    .where(and(eq(shares.code, code), isNull(shares.revokedAt)));
}

const BOT_UA =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|slack|skype|vkshare|pinterest|bitly|nuzzel|tumblr|outbrain|headless|lighthouse|phantom|curl|wget|python|go-http|java\/|okhttp|node-fetch|axios|undici|httpclient|libwww|scrapy|monitor|uptime/i;

/** Link unfurlers, crawlers, prefetchers and scripts don't count as views. */
export function isLikelyBot(headers: Headers): boolean {
  const ua = headers.get("user-agent") ?? "";
  if (!ua.trim()) return true;
  if (BOT_UA.test(ua)) return true;
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`;
  if (/prefetch|preview/i.test(purpose)) return true;
  return false;
}
