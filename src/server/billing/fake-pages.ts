import { PRO_PRICING, type BillingInterval } from "@/lib/entitlements";
import { HttpError } from "../http";
import { getSessionUser } from "../session";
import { billingMode, fakeAllowed } from "./config";
import { getFakeBilling } from "./registry";
import { getAccount } from "./store";
import type { SubscriptionSnapshot } from "./provider";

/**
 * Stand-in Checkout and customer-portal pages for the fake provider (development and e2e
 * only; 404 otherwise). Plain server-rendered HTML with system colours so they read as "not
 * Credo, not Stripe": a test harness.
 */

export function assertFakeMode(): void {
  if (!fakeAllowed() || billingMode() !== "fake") throw new HttpError(404, "not_found");
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function page(title: string, body: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;font-family:system-ui,sans-serif}
body{margin:0;background:Canvas;color:CanvasText}
main{max-width:26rem;margin:0 auto;padding:32px 20px}
.tag{display:inline-block;font-size:11px;letter-spacing:.08em;text-transform:uppercase;border:1px solid GrayText;border-radius:99px;padding:2px 8px;color:GrayText}
h1{font-size:26px;margin:16px 0 4px}
p{line-height:1.45}
.muted{color:GrayText;font-size:14px}
.price{font-size:40px;font-weight:600;margin:20px 0 4px}
form{margin:0}
button{display:block;width:100%;min-height:48px;margin-top:12px;border-radius:10px;font:inherit;font-size:16px;font-weight:600;border:1px solid GrayText;background:transparent;color:CanvasText;cursor:pointer}
button.primary{background:CanvasText;color:Canvas;border-color:CanvasText}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:20px 0}
dt{color:GrayText}
dd{margin:0}
</style></head><body><main><span class="tag">Test mode · no real payment</span>${body}</main></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export function redirect(url: string): Response {
  return new Response(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });
}

/** The signed-in user's fake customer id; 404 unless `customerId` is theirs. */
export async function requireOwnCustomer(request: Request, customerId: string | null): Promise<void> {
  const user = await getSessionUser(request);
  if (!user || !customerId) throw new HttpError(404, "not_found");
  const row = await getAccount(user.id);
  if (row?.stripeCustomerId !== customerId) throw new HttpError(404, "not_found");
}

export function checkoutPage(sessionId: string, interval: BillingInterval): Response {
  const p = PRO_PRICING[interval];
  return page(
    "Test checkout",
    `<h1>Credo Pro · ${esc(p.label)}</h1>
<p class="price">${esc(p.price)} <span class="muted">${esc(p.unit)}</span></p>
<p class="muted">${esc(p.note)}</p>
<form method="post"><input type="hidden" name="session" value="${esc(sessionId)}">
<button class="primary" name="action" value="pay" type="submit">Pay ${esc(p.price)}</button>
<button name="action" value="cancel" type="submit">Back to Credo</button></form>`,
  );
}

const fmt = (ms: number | null) =>
  ms == null ? "—" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(ms));

export function portalPage(portalId: string, subs: SubscriptionSnapshot[], lifetime: boolean): Response {
  const live = subs.find((s) => s.status !== "canceled" && s.status !== "incomplete_expired") ?? null;
  const rows = live
    ? `<dl><dt>Plan</dt><dd>Pro · ${live.interval === "year" ? "Yearly" : "Monthly"}</dd>
<dt>Status</dt><dd>${esc(live.status)}${live.cancelAtPeriodEnd ? " · cancels at period end" : ""}</dd>
<dt>${live.cancelAtPeriodEnd ? "Ends" : "Renews"}</dt><dd>${esc(fmt(live.currentPeriodEnd))}</dd></dl>`
    : `<p>${lifetime ? "Pro · Lifetime. Nothing renews." : "No active subscription."}</p>`;
  const actions = live
    ? [
        live.cancelAtPeriodEnd
          ? `<button name="action" value="resume" type="submit">Resume subscription</button>`
          : `<button name="action" value="cancel" type="submit">Cancel subscription</button>`,
        live.status === "past_due"
          ? `<button name="action" value="fix" type="submit">Update payment method</button>`
          : `<button name="action" value="fail" type="submit">Simulate a failed renewal</button>`,
      ].join("")
    : "";
  return page(
    "Test billing portal",
    `<h1>Manage billing</h1>${rows}
<form method="post"><input type="hidden" name="session" value="${esc(portalId)}">${actions}
<button class="primary" name="action" value="return" type="submit">Return to Credo</button></form>`,
  );
}

export { getFakeBilling };
