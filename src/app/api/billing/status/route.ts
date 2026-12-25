import { connection } from "next/server";
import { billingStatus } from "@/server/billing/checkout";
import { handle, json } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { getSessionUser } from "@/server/session";

/**
 * `GET /api/billing/status[?onboardedAt=<ms>][&refresh=1]` → `BillingStatus`.
 *
 * Works signed out (billing mode, trial length and launch time only). For a signed-in user it creates their
 * billing row on first sight; `onboardedAt` (the device's onboarding time) may only move the
 * trial start earlier — clamped to the past year, never later than an existing start — and, with
 * `refresh=1`, it re-reads their state from Stripe first (rate limited).
 */
export async function GET(request: Request) {
  await connection();
  return handle(async () => {
    const url = new URL(request.url);
    const onboarded = Number(url.searchParams.get("onboardedAt"));
    const refresh = url.searchParams.get("refresh") === "1";
    const user = await getSessionUser(request);
    if (user && refresh) await enforceRateLimit(`billing-refresh:${user.id}`, { windowMs: 60_000, max: 20 });
    const status = await billingStatus(user, {
      onboardedAt: Number.isFinite(onboarded) && onboarded > 0 ? onboarded : null,
      refresh,
    });
    return json(status);
  });
}
