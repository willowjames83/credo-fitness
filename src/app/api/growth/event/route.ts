import { z } from "zod";
import { GROWTH_EVENTS, normalizeSource } from "@/lib/growth";
import { getDb } from "@/server/db";
import { countBrowserEvent, limitEvents } from "@/server/growth/counters";
import { normalizeLanding } from "@/server/growth/landing";
import { HttpError, assertSameOrigin, handle, readJson } from "@/server/http";
import { isLikelyBot } from "@/server/share/store";

const eventSchema = z.strictObject({
  event: z.enum(GROWTH_EVENTS),
  source: z.string().max(200).optional(),
  landing: z.string().max(200).optional(),
});

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * `POST /api/growth/event` `{ event, source?, landing? }` → 204. Adds one to a daily total and
 * stores nothing about who sent it (`docs/GROWTH.md`). Also 204, and nothing counted: without a
 * database, for a browser that sends `DNT: 1` or `Sec-GPC: 1`, and for crawlers.
 */
export async function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const { headers } = request;
    const db = getDb();
    if (!db || headers.get("dnt") === "1" || headers.get("sec-gpc") === "1" || isLikelyBot(headers)) return done();
    await limitEvents(request, db);
    const parsed = eventSchema.safeParse(await readJson(request, 1_024));
    if (!parsed.success) throw new HttpError(400, "invalid_request");
    const { event, source, landing } = parsed.data;
    await countBrowserEvent({ event, source: normalizeSource(source), landing: normalizeLanding(landing) }, db);
    return done();
  });
}
