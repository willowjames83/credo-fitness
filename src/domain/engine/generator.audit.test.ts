/**
 * PROGRAMMING.md §4 proof, 2–3 days (4 days: generator.audit-4day.test.ts; 5–6: generator.audit-frequent.test.ts — split
 * so the files run in parallel). See `auditMatrix` for what is asserted.
 */
import { auditMatrix } from "../testing/plan-checks";

auditMatrix([2, 3]);
