import { z } from "zod";
import { billingActive } from "@/server/billing/config";
import { startCheckout } from "@/server/billing/checkout";
import { billingUnavailable } from "@/server/billing/registry";
import { HttpError, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";

const bodySchema = z.strictObject({ interval: z.enum(["month", "year", "lifetime"]) });

/**
 * `POST /api/billing/checkout { interval }` → `{ url, reused }`: a Stripe Checkout Session for
 * the signed-in user (subscription mode for month/year, payment mode for lifetime). 409
 * `already_subscribed` when they already have Pro that this purchase would duplicate.
 */
export async function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser(request);
    if (!billingActive()) throw billingUnavailable();
    await enforceRateLimit(`billing-checkout:${user.id}`, { windowMs: 60_000, max: 10 });
    const parsed = bodySchema.safeParse(await readJson(request, 1_024));
    if (!parsed.success) throw new HttpError(400, "invalid_request", { message: "Choose monthly, yearly or lifetime." });
    return json(await startCheckout(user, parsed.data.interval));
  });
}
