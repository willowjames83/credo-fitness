import { connection } from "next/server";
import { assertFakeMode, getFakeBilling, portalPage, redirect, requireOwnCustomer } from "@/server/billing/fake-pages";
import { getAccount } from "@/server/billing/store";
import { HttpError, assertSameOrigin, handle } from "@/server/http";
import { getSessionUser } from "@/server/session";

/** Fake customer portal (development and e2e only). */
export async function GET(request: Request) {
  await connection();
  return handle(async () => {
    assertFakeMode();
    const fake = getFakeBilling();
    const portal = fake.portal(new URL(request.url).searchParams.get("session") ?? "");
    if (!portal) throw new HttpError(404, "not_found");
    await requireOwnCustomer(request, portal.customerId);
    const user = await getSessionUser(request);
    const row = user ? await getAccount(user.id) : null;
    return portalPage(portal.id, fake.subscriptionsFor(portal.customerId), row?.lifetime ?? false);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    assertFakeMode();
    assertSameOrigin(request);
    const form = await request.formData();
    const fake = getFakeBilling();
    const portal = fake.portal(String(form.get("session") ?? ""));
    if (!portal) throw new HttpError(404, "not_found");
    await requireOwnCustomer(request, portal.customerId);
    const action = String(form.get("action") ?? "");
    if (action === "return") return redirect(portal.returnUrl);
    const live = fake
      .subscriptionsFor(portal.customerId)
      .find((s) => s.status !== "canceled" && s.status !== "incomplete_expired");
    if (live) {
      if (action === "cancel") fake.setCancelAtPeriodEnd(live.id, true);
      else if (action === "resume") fake.setCancelAtPeriodEnd(live.id, false);
      else if (action === "fail") fake.failRenewal(live.id);
      else if (action === "fix") fake.fixPayment(live.id);
    }
    return redirect(new URL(`/api/billing/fake/portal?session=${portal.id}`, request.url).toString());
  });
}
