import { z } from "zod";
import { fakeAllowed, setBillingModeOverride } from "@/server/billing/config";
import { getFakeBilling } from "@/server/billing/registry";
import { ensureAccount, getAccount, updateAccount } from "@/server/billing/store";
import { HttpError, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { requireUser } from "@/server/session";

const DAY = 86_400_000;

const bodySchema = z.discriminatedUnion("action", [
  /** `"off"` shows the billing-not-configured experience; `null` restores the environment's mode. */
  z.object({ action: z.literal("mode"), mode: z.enum(["off"]).nullable() }),
  /** Move the signed-in user's trial start to `daysAgo` days ago. */
  z.object({ action: z.literal("trial"), daysAgo: z.number().min(0).max(400) }),
  z.object({ action: z.literal("advance"), days: z.number().min(0).max(800) }),
  z.object({ action: z.enum(["renew", "fail", "fix", "cancel", "resume", "refund", "state"]) }),
]);

/**
 * `POST /api/billing/fake/control` — test controls for the fake provider (only with
 * `CREDO_BILLING_FAKE=1` outside production; 404 otherwise). Used by `e2e/billing.spec.ts`.
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!fakeAllowed()) throw new HttpError(404, "not_found");
    assertSameOrigin(request);
    const parsed = bodySchema.safeParse(await readJson(request, 2_048));
    if (!parsed.success) throw new HttpError(400, "invalid_request");
    const body = parsed.data;
    const fake = getFakeBilling();

    if (body.action === "mode") {
      setBillingModeOverride(body.mode);
      return json({ ok: true });
    }

    const user = await requireUser(request);
    const row = await ensureAccount(user.id, Date.now());
    if (body.action === "trial") {
      await updateAccount(user.id, { trialStartedAt: Date.now() - body.daysAgo * DAY });
      return json({ ok: true });
    }
    if (body.action === "advance") {
      fake.advance(body.days * DAY);
      await fake.flush();
      return json({ ok: true, now: fake.now() });
    }
    const customer = row.stripeCustomerId;
    const sub = customer
      ? fake.subscriptionsFor(customer).find((s) => s.status !== "canceled" && s.status !== "incomplete_expired")
      : undefined;
    if (body.action === "state") {
      return json({ account: await getAccount(user.id), subscriptions: customer ? fake.subscriptionsFor(customer) : [] });
    }
    if (body.action === "refund") {
      if (!row.lifetimePaymentIntentId) throw new HttpError(404, "not_found");
      fake.refund(row.lifetimePaymentIntentId);
    } else {
      if (!sub) throw new HttpError(404, "not_found");
      if (body.action === "renew") fake.renew(sub.id);
      else if (body.action === "fail") fake.failRenewal(sub.id);
      else if (body.action === "fix") fake.fixPayment(sub.id);
      else if (body.action === "cancel") fake.setCancelAtPeriodEnd(sub.id, true);
      else if (body.action === "resume") fake.setCancelAtPeriodEnd(sub.id, false);
    }
    await fake.flush();
    return json({ ok: true });
  });
}
