import { getAllSlugs } from "@/lib/blog";
import { GROWTH_LANDINGS } from "@/lib/growth";

/** Apart from `counters.ts` so that billing and auth, which count too, do not load the blog. */
const LANDINGS = new Set<string>([...GROWTH_LANDINGS, ...getAllSlugs()]);

/** A known first page or a real post's slug; anything else is `other`. */
export function normalizeLanding(raw: string | undefined): string {
  return raw && LANDINGS.has(raw) ? raw : "other";
}
