import { connection } from "next/server";
import { getAiProvider } from "@/server/ai";
import { assertCan, getEntitlement } from "@/server/billing";
import { buildCoachMessages, buildCoachSystem } from "@/server/coach/prompt";
import { COACH_LIMITS, coachRequestSchema } from "@/server/coach/schema";
import { quotaExceeded, requireAi, streamCoachReply } from "@/server/coach/http";
import { QuotaExceededError, consumeQuota, quotaHeaders, readQuota, refundQuota } from "@/server/coach/usage";
import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { getSessionUser, requireUser } from "@/server/session";
import { can } from "@/lib/entitlements";

/** Burst guard on top of the daily quota: a person types maybe one message every few seconds. */
const BURST = { windowMs: 60_000, max: 12 };
const COACH_MAX_TOKENS = 8_000;

/**
 * `GET /api/coach` → `{ available, accounts, signedIn, quota, entitlement }`: whether the coach
 * can answer here, how many messages and plans the signed-in user has left today, and whether
 * their plan includes the coach and AI plans (`entitlement: { plan, coach, aiPlans,
 * billingEnabled, upgradeUrl }`, `null` when signed out). With billing off both are `true`.
 */
export async function GET(request: Request) {
  return handle(async () => {
    await connection();
    const accounts = getFeatures().accounts;
    const available = accounts && getAiProvider() !== null;
    const user = accounts ? await getSessionUser(request) : null;
    const quota =
      user && available
        ? { coach: await readQuota(user.id, "coach"), plan: await readQuota(user.id, "plan") }
        : null;
    let entitlement = null;
    if (user) {
      const ent = await getEntitlement(user.id);
      entitlement = {
        plan: ent.plan,
        billingEnabled: ent.billingEnabled,
        coach: can("coach", ent),
        aiPlans: can("ai_plans", ent),
        upgradeUrl: "/app/you/plan",
      };
    }
    return json({ available, accounts, signedIn: user !== null, quota, entitlement });
  });
}

/**
 * `POST /api/coach` `{ messages, context }` → NDJSON stream of `{t:"delta",text}` … `{t:"done"}`
 * (or `{t:"error",code,message,retryable}`). Signed-in users with the `coach` feature only
 * (402 `payment_required` otherwise); 50 messages per rolling day.
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    const provider = requireAi();
    await assertCan(user.id, "coach");
    await enforceRateLimit(`coach:${user.id}`, BURST);

    const parsed = coachRequestSchema.safeParse(await readJson(request, COACH_LIMITS.maxBodyBytes));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, "invalid_request", {
        message: issue?.message ?? "Invalid request.",
        path: (issue?.path ?? []).map(String).join("."),
      });
    }

    let consumed;
    try {
      consumed = await consumeQuota(user.id, "coach");
    } catch (error) {
      if (error instanceof QuotaExceededError) return quotaExceeded(error.state);
      throw error;
    }

    const { messages, context } = parsed.data;
    return streamCoachReply({
      provider,
      request: {
        system: buildCoachSystem(context),
        messages: buildCoachMessages(messages),
        maxTokens: COACH_MAX_TOKENS,
        effort: "low",
      },
      clientSignal: request.signal,
      headers: quotaHeaders(consumed.state),
      onEmptyFailure: () => refundQuota(user.id, consumed.usageId),
    });
  });
}
