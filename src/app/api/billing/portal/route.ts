import { billingActive } from "@/server/billing/config";
import { openPortal } from "@/server/billing/checkout";
import { billingUnavailable } from "@/server/billing/registry";
import { assertSameOrigin, handle, json } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";

/** `POST /api/billing/portal` → `{ url }`: the Stripe customer portal for the signed-in user. */
export async function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser(request);
    if (!billingActive()) throw billingUnavailable();
    await enforceRateLimit(`billing-portal:${user.id}`, { windowMs: 60_000, max: 10 });
    return json(await openPortal(user));
  });
}
