import { describe, expect, it } from "vitest";
import { billingTransitions } from "./billing-transitions";

type State = Parameters<typeof billingTransitions>[0];
const none: State = { subscriptionId: null, subscriptionStatus: null, interval: null, cancelAtPeriodEnd: false, lifetime: false };
const sub = (subscriptionStatus: string, extra: Partial<State> = {}): State => ({
  ...none,
  subscriptionId: "sub_1",
  interval: "month",
  subscriptionStatus,
  ...extra,
});

describe("billingTransitions", () => {
  it.each<[string, State, State, string[]]>([
    ["a first monthly subscription", none, sub("active"), ["subscription_started_month"]],
    ["a first yearly subscription", none, sub("active", { interval: "year" }), ["subscription_started_year"]],
    ["the first payment pending, then paid", sub("incomplete"), sub("active"), ["subscription_started_month"]],
    ["coming back after a cancelled one", sub("canceled"), sub("active", { subscriptionId: "sub_2" }), ["subscription_started_month"]],
    ["nothing changed (a replay)", sub("active"), sub("active"), []],
    ["still waiting for the first payment", none, sub("incomplete"), []],
    ["a failed renewal", sub("active"), sub("past_due"), []],
    ["a recovered renewal", sub("unpaid"), sub("active"), []],
    ["a switch to yearly", sub("active"), sub("active", { interval: "year" }), []],
    ["a second live subscription taking over", sub("active"), sub("active", { subscriptionId: "sub_2" }), []],
    ["cancelled at the period end", sub("active"), sub("active", { cancelAtPeriodEnd: true }), ["subscription_canceled"]],
    ["the period then running out", sub("active", { cancelAtPeriodEnd: true }), sub("canceled"), []],
    ["ended at once", sub("active"), sub("canceled"), ["subscription_canceled"]],
    ["ended after failed payments", sub("unpaid"), sub("canceled"), ["subscription_canceled"]],
    ["a first payment that never came", sub("incomplete"), sub("incomplete_expired"), []],
    ["a cancellation taken back", sub("active", { cancelAtPeriodEnd: true }), sub("active"), []],
    ["lifetime bought", none, { ...none, lifetime: true }, ["lifetime_purchased"]],
    ["lifetime refunded", { ...none, lifetime: true }, none, ["refund"]],
  ])("%s", (_name, before, after, events) => expect(billingTransitions(before, after)).toEqual(events));
});
