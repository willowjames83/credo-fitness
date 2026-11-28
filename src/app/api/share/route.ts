import { assertCan } from "@/server/billing";
import { getEnv, getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { SHARE_MAX_BODY_BYTES, createShareSchema } from "@/server/share/schema";
import { ShareLimitError, createShare, listShares } from "@/server/share/store";

const CREATE_LIMIT = { windowMs: 60 * 60_000, max: 30 };

function shareUrl(request: Request, code: string): string {
  const base = getEnv().NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  return new URL(`/s/${code}`, base).toString();
}

/** `GET /api/share` → the signed-in user's live links `{ shares: [{ code, kind, title, createdAt, viewCount, url }] }`. */
export async function GET(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    const user = await requireUser(request);
    const list = await listShares(user.id);
    return json({ shares: list.map((s) => ({ ...s, url: shareUrl(request, s.code) })) });
  });
}

/**
 * `POST /api/share` `{ snapshot }` → `{ code, url }`. The snapshot is a self-contained copy.
 * Needs the `share_links` feature (402 `payment_required` otherwise).
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    // Creating public links is Pro; reading a link and revoking your own stay open on any plan.
    await assertCan(user.id, "share_links");
    await enforceRateLimit(`share:${user.id}`, CREATE_LIMIT);
    const parsed = createShareSchema.safeParse(await readJson(request, SHARE_MAX_BODY_BYTES));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, "invalid_request", {
        message: issue?.message ?? "Invalid snapshot.",
        path: (issue?.path ?? []).map(String).join("."),
      });
    }
    try {
      const { code } = await createShare(user.id, parsed.data.snapshot);
      return json({ code, url: shareUrl(request, code) }, { status: 201 });
    } catch (error) {
      if (error instanceof ShareLimitError) {
        throw new HttpError(429, "rate_limited", { message: "You have too many shared links. Revoke some first." });
      }
      throw error;
    }
  });
}
