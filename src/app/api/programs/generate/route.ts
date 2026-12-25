import { randomUUID } from "node:crypto";
import { AiError, type AiErrorCode, type AiProvider } from "@/server/ai/provider";
import { assertCan } from "@/server/billing";
import { enforceRateLimit } from "@/server/rate-limit";
import { quotaExceeded, requireAi } from "@/server/coach/http";
import { generatePlan } from "@/server/coach/plan";
import { planBodySchema } from "@/server/coach/schema";
import { QuotaExceededError, consumeQuota, quotaHeaders, refundQuota } from "@/server/coach/usage";
import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { requireUser } from "@/server/session";

/** Failures raised after the model answered: the call ran to the end and is billed. */
const ANSWERED: ReadonlySet<AiErrorCode> = new Set(["refused", "truncated", "invalid_output"]);

/** The provider, plus whether any structured-output call has run to completion through it. */
function trackAnswers(provider: AiProvider): { tracked: AiProvider; answered: () => boolean } {
  let answered = false;
  const tracked: AiProvider = {
    id: provider.id,
    chatModel: provider.chatModel,
    streamText: (request) => provider.streamText(request),
    async generateJson(request) {
      try {
        const output = await provider.generateJson(request);
        answered = true;
        return output;
      } catch (error) {
        if (error instanceof AiError && ANSWERED.has(error.code)) answered = true;
        throw error;
      }
    },
  };
  return { tracked, answered: () => answered };
}

/**
 * `POST /api/programs/generate` `{ request: PlanRequest, context }` →
 * `{ program, origin: "ai" | "repaired" | "fallback", notice, warnings, quota }`.
 * Needs the `ai_plans` feature (402 `payment_required` otherwise).
 *
 * Each request takes one slot of the daily plan quota. The slot is given back only when no model
 * call completed (the provider was unreachable, overloaded, …). A fallback after the model
 * answered with unusable plans still counts: those calls were paid for, and refunding them would
 * let notes that always break the rules make unlimited calls.
 *
 * The program is a plain `Program` (source `"ai"`, or `"adaptive"` for the rule-based fallback)
 * that the client saves to its local database like any other. Nothing is stored server-side.
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    const provider = requireAi();
    await assertCan(user.id, "ai_plans");
    await enforceRateLimit(`plan:${user.id}`, { windowMs: 60_000, max: 6 });

    const parsed = planBodySchema.safeParse(await readJson(request, 96_000));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, "invalid_request", {
        message: issue?.message ?? "Invalid request.",
        path: (issue?.path ?? []).map(String).join("."),
      });
    }

    let consumed;
    try {
      consumed = await consumeQuota(user.id, "plan");
    } catch (error) {
      if (error instanceof QuotaExceededError) return quotaExceeded(error.state);
      throw error;
    }

    const { tracked, answered } = trackAnswers(provider);
    try {
      const result = await generatePlan({
        provider: tracked,
        request: parsed.data.request,
        context: parsed.data.context,
        id: randomUUID(),
        now: Date.now(),
        signal: request.signal,
      });
      const refund = !answered();
      if (refund) await refundQuota(user.id, consumed.usageId);
      const quota = refund
        ? { ...consumed.state, used: consumed.state.used - 1, remaining: consumed.state.remaining + 1 }
        : consumed.state;
      return json(
        {
          program: result.program,
          origin: result.origin,
          notice: result.notice,
          warnings: result.issues.filter((i) => i.severity === "warning").map((i) => i.message),
          quota,
        },
        { headers: quotaHeaders(quota) },
      );
    } catch (error) {
      // A client abort is not refunded (the model call already ran; see streamCoachReply).
      if (error instanceof AiError && error.code === "aborted") return new Response(null, { status: 499 });
      if (!answered()) await refundQuota(user.id, consumed.usageId).catch(() => {});
      throw error;
    }
  });
}
