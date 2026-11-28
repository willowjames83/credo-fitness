import { billingActive } from "@/server/billing/config";
import { billingUnavailable, getBillingProvider } from "@/server/billing/registry";
import { handleWebhook } from "@/server/billing/webhooks";
import { HttpError, handle } from "@/server/http";

/** Stripe events are small; anything bigger is not from Stripe. */
const MAX_BODY_BYTES = 512 * 1024;

/**
 * `POST /api/billing/webhook` — Stripe webhook endpoint. The signature is verified over the raw
 * body (`request.text()`, never parsed first), events are processed once by id, and the user's
 * state is re-read from Stripe. 400 for a bad signature, 500 (Stripe retries) on failure.
 * Not cookie-authenticated, so no same-origin check: the signature is the authentication.
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!billingActive()) throw billingUnavailable();
    const declared = Number(request.headers.get("content-length") ?? NaN);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new HttpError(413, "payload_too_large");
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, "payload_too_large");
    return handleWebhook(raw, request.headers, { provider: getBillingProvider() });
  });
}
