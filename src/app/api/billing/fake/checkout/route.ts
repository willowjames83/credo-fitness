import { connection } from "next/server";
import {
  assertFakeMode,
  checkoutPage,
  getFakeBilling,
  redirect,
  requireOwnCustomer,
} from "@/server/billing/fake-pages";
import { HttpError, assertSameOrigin, handle } from "@/server/http";

/** Fake Checkout (development and e2e only): `GET ?session=` shows it, `POST` pays or goes back. */
export async function GET(request: Request) {
  await connection();
  return handle(async () => {
    assertFakeMode();
    const id = new URL(request.url).searchParams.get("session") ?? "";
    const session = getFakeBilling().session(id);
    if (!session || !session.interval) throw new HttpError(404, "not_found");
    await requireOwnCustomer(request, session.customerId);
    if (session.status !== "open") return redirect(session.status === "complete" ? session.successUrl : session.cancelUrl);
    return checkoutPage(session.id, session.interval);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    assertFakeMode();
    assertSameOrigin(request);
    const form = await request.formData();
    const fake = getFakeBilling();
    const session = fake.session(String(form.get("session") ?? ""));
    if (!session) throw new HttpError(404, "not_found");
    await requireOwnCustomer(request, session.customerId);
    if (form.get("action") !== "pay") return redirect(session.cancelUrl);
    const done = fake.completeCheckout(session.id);
    return redirect(done.successUrl);
  });
}
