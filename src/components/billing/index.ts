/**
 * Billing UI. See `docs/BILLING.md`.
 *
 *   useEntitlement() / useCan(feature) / useShowUpgrades()   — the current plan (client)
 *   <ProGate feature> / <UpgradePrompt feature> / <ProBadge> / <LockedValue>
 *   <TrialBanner />                                          — the one calm plan notice (Today)
 *   <PlanRow />                                              — the You hub row
 */
export { LockedValue, ProBadge, ProGate, UpgradePrompt, planHref, type ProGateProps, type UpgradePromptProps } from "./pro-gate";
export { TrialBanner } from "./trial-banner";
export { PlanRow } from "./plan-row";
export {
  clientEntitlement,
  refreshBillingStatus,
  useBillingStatus,
  useCan,
  useEntitlement,
  useShowUpgrades,
  type BillingStatus,
  type ClientEntitlement,
} from "./use-entitlement";
