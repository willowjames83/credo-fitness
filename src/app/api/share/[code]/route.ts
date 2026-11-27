import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { getPublicShare, revokeShare } from "@/server/share/store";

/** `GET /api/share/[code]` → the public snapshot `{ code, snapshot, createdAt }` (no login). */
export async function GET(request: Request, ctx: RouteContext<"/api/share/[code]">) {
  return handle(async () => {
    if (!getFeatures().accounts) throw new HttpError(404, "not_found");
    const { code } = await ctx.params;
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    await enforceRateLimit(`share-read:${ip}`, { windowMs: 60_000, max: 120 });
    const share = await getPublicShare(code);
    if (!share) throw new HttpError(404, "not_found");
    return json({ code: share.code, snapshot: share.snapshot, createdAt: share.createdAt });
  });
}

/** `DELETE /api/share/[code]` → 204. Owner only; anyone else gets 404 (no hint the code exists). */
export async function DELETE(request: Request, ctx: RouteContext<"/api/share/[code]">) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    const { code } = await ctx.params;
    const ok = await revokeShare(user.id, code);
    if (!ok) throw new HttpError(404, "not_found");
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  });
}
