/**
 * "Build my plan from this": hands the answers to onboarding as its draft. Loaded on demand (the
 * draft module brings the plan engine, and the profile check brings the local database), so the
 * public page stays light.
 */
import { ONBOARDING_STORAGE_KEY, prefillDraft, type DraftPrefill } from "@/components/onboarding/draft";
import { getProfile } from "@/data/repo";

/** Never touches a draft already under way, or a device that already has a profile. */
export async function savePlanDraft(answers: DraftPrefill): Promise<void> {
  if (window.localStorage.getItem(ONBOARDING_STORAGE_KEY) !== null) return;
  if (await getProfile()) return;
  window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(prefillDraft(answers, navigator.language)));
}
