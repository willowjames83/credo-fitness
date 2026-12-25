import { createHash, timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { growthSummary } from "@/server/growth/summary";
import { HttpError, accountsDisabled, handle, json } from "@/server/http";

const daysSchema = z.coerce.number().int().min(1).max(366);

/** Compares digests, so neither the content nor the length of the token shows in the timing. */
function holdsToken(request: Request, token: string): boolean {
  const given = /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(token));
}

/**
 * `GET /api/growth/summary?days=28` → `GrowthSummary` (totals only, `docs/GROWTH.md`). For the
 * owner: `Authorization: Bearer $CREDO_GROWTH_TOKEN`, else 401. Without that variable the route
 * does not exist (404).
 */
export async function GET(request: Request) {
  await connection();
  return handle(async () => {
    const token = getEnv().CREDO_GROWTH_TOKEN;
    if (!token) throw new HttpError(404, "not_found");
    if (!holdsToken(request, token)) throw new HttpError(401, "unauthorized", {}, { "WWW-Authenticate": "Bearer" });
    const db = getDb();
    if (!db) throw accountsDisabled();
    const days = daysSchema.safeParse(new URL(request.url).searchParams.get("days") ?? 28);
    if (!days.success) throw new HttpError(400, "invalid_request", { message: "days is a whole number from 1 to 366." });
    return json(await growthSummary(db, days.data));
  });
}
