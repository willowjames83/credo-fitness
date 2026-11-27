import { generateProgram, type Program, type Timestamp } from "@/domain";
import {
  FOCUS_GOAL,
  hasBlockingIssues,
  planCatalogue,
  planIssues,
  toProgram,
  type CoachContext,
  type PlanIssue,
} from "@/domain/coach";
import { programSchema } from "@/data/schemas";
import { AiError, type AiMessage, type AiProvider } from "../ai/provider";
import { buildPlanRepairMessage, buildPlanSystem, buildPlanUserMessage } from "./prompt";
import { applyEngineFields, engineIssues, planOutputSchema, prefsForGenerator, type PlanRequestWithPrefs } from "./plan-rules";

/**
 * AI plan generation: ask for a plan with structured output, check it against the rules, ask
 * for one repair if it breaks any, and fall back to the rule-based generator if it still does
 * (or the provider fails). The result is always a valid, saveable `Program`.
 */

export type PlanOrigin = "ai" | "repaired" | "fallback";

export interface PlanResult {
  program: Program;
  origin: PlanOrigin;
  /** Shown to the athlete when the plan is not the model's first answer. */
  notice: string | null;
  /** Remaining warnings (errors only appear for a fallback plan, for diagnostics). */
  issues: PlanIssue[];
  /** Unknown exercise ids the model used (dropped). */
  dropped: string[];
}

const PLAN_MAX_TOKENS = 32_000;

export const FALLBACK_NOTICE_BUSY =
  "The coach is unavailable right now, so this plan comes from Credo's own training engine. It follows the same principles.";

export const FALLBACK_NOTICE =
  "The coach couldn't put together a plan that met Credo's rules, so this one comes from Credo's own training engine. It follows the same principles.";

function attempt(
  raw: unknown,
  request: PlanRequestWithPrefs,
  catalogue: ReturnType<typeof planCatalogue>,
  opts: { id: string; now: Timestamp },
) {
  const converted = toProgram(raw, request, catalogue, opts);
  const dropped = converted.dropped;
  const program = applyEngineFields(converted.program, raw);
  const issues = [...planIssues(program, request, catalogue), ...(program.days.length > 0 ? engineIssues(program, request) : [])];
  const parsed = programSchema.safeParse(program);
  if (!parsed.success) {
    issues.push({ severity: "error", code: "bad_prescription", message: `Invalid plan field: ${parsed.error.issues[0]?.path.join(".")}` });
  }
  if (dropped.length) {
    issues.push({ severity: "warning", code: "bad_prescription", message: `Unknown exercise ids were removed: ${dropped.slice(0, 8).join(", ")}.` });
  }
  return { program, dropped, issues };
}

export function fallbackPlan(request: PlanRequestWithPrefs, opts: { id: string; now: Timestamp }): Program {
  return generateProgram(
    { experience: request.experience, goal: FOCUS_GOAL[request.focus] },
    {
      daysPerWeek: request.daysPerWeek,
      sessionMinutes: request.sessionMinutes,
      ...prefsForGenerator(request),
      focusMuscles: [],
      excludeMuscles: [],
      updatedAt: opts.now,
    },
    request.equipment,
    { now: opts.now, id: opts.id, exercisePrefs: { favorites: request.favorites, avoid: request.avoided } },
  );
}

export async function generatePlan(input: {
  provider: AiProvider;
  request: PlanRequestWithPrefs;
  context: CoachContext | null;
  id: string;
  now: Timestamp;
  signal?: AbortSignal;
}): Promise<PlanResult> {
  const { provider, request, context, id, now, signal } = input;
  const catalogue = planCatalogue(request.equipment, { favorites: request.favorites, avoided: request.avoided });
  const system = buildPlanSystem(context);
  const messages: AiMessage[] = [{ role: "user", content: buildPlanUserMessage(request, catalogue) }];
  const opts = { id, now };

  const ask = () => provider.generateJson({ system, messages, schema: planOutputSchema(), maxTokens: PLAN_MAX_TOKENS, effort: "high", signal });
  const fallback = (issues: PlanIssue[], dropped: string[], notice = FALLBACK_NOTICE): PlanResult => ({
    program: fallbackPlan(request, opts),
    origin: "fallback",
    notice,
    issues,
    dropped,
  });

  let raw: unknown;
  try {
    raw = await ask();
  } catch (error) {
    if (error instanceof AiError && error.code === "aborted") throw error;
    if (!(error instanceof AiError) || (error.code !== "invalid_output" && error.code !== "truncated")) {
      return fallback([], [], FALLBACK_NOTICE_BUSY);
    }
    raw = null;
  }

  const first = attempt(raw, request, catalogue, opts);
  if (!hasBlockingIssues(first.issues)) {
    return { program: first.program, origin: "ai", notice: null, issues: first.issues, dropped: first.dropped };
  }

  // One repair round, with the problems spelled out.
  const problems = first.issues.filter((i) => i.severity === "error").map((i) => i.message);
  messages.push({ role: "assistant", content: raw === null ? "{}" : JSON.stringify(raw) });
  messages.push({ role: "user", content: buildPlanRepairMessage(problems) });
  let repairedRaw: unknown;
  try {
    repairedRaw = await ask();
  } catch (error) {
    if (error instanceof AiError && error.code === "aborted") throw error;
    return fallback(first.issues, first.dropped);
  }
  const second = attempt(repairedRaw, request, catalogue, opts);
  if (!hasBlockingIssues(second.issues)) {
    return {
      program: second.program,
      origin: "repaired",
      notice: null,
      issues: second.issues,
      dropped: [...new Set([...first.dropped, ...second.dropped])],
    };
  }
  return fallback(second.issues, [...new Set([...first.dropped, ...second.dropped])]);
}
