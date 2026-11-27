import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/** Ready-made conversation starters. They only ask the model to use the tools; no data is embedded. */

const user = (text: string) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "weekly_review",
    {
      title: "Weekly review",
      description: "Review the last week across all four pillars and pick one thing to focus on next week.",
    },
    () =>
      user(
        "Give me my weekly Credo review. Use get_scores (with the week-over-week change), list_workouts and get_personal_records for the last 7 days, " +
          "get_cardio_summary, get_protein for the last 7 days and get_stability_summary. Summarise each pillar in a sentence or two with real numbers, " +
          "call out wins (PRs, streaks), name the weakest pillar, and end with one concrete focus for next week.",
      ),
  );

  server.registerPrompt(
    "plan_next_session",
    {
      title: "Plan my next session",
      description: "Look at the active program, recovery and recent progress, and lay out the next workout with weights.",
      argsSchema: { minutes: z.string().optional().describe("Time available, in minutes (optional).") },
    },
    ({ minutes }) =>
      user(
        "Plan my next strength session. Use get_program for the next session and its recommended weights, get_recovery to check which regions are still fatigued, " +
          "and get_progression_insights. If no program is active, suggest one from list_programs. " +
          (minutes ? `I have about ${minutes} minutes, so trim accessories to fit. ` : "") +
          "Lay it out as exercise · sets × reps @ weight, with one line on why for anything you change.",
      ),
  );

  server.registerPrompt(
    "why_score_changed",
    {
      title: "Why did my score change?",
      description: "Explain what moved the Credo Score since last week, component by component.",
    },
    () =>
      user(
        "Why did my Credo Score change? Use get_scores (components and week-over-week deltas) and get_score_history for the last 4 weeks. " +
          "Find which pillars and which components moved, connect them to what I logged (or didn't) using list_workouts, list_cardio_sessions and get_protein, " +
          "and tell me the single change that would raise it most next week.",
      ),
  );

  server.registerPrompt(
    "log_from_notes",
    {
      title: "Log a workout from my notes",
      description: "Turn a free-text description of a session into a logged workout.",
      argsSchema: { notes: z.string().describe("What you did, e.g. \"bench 3x5 at 185, rows 3x10 at 135, plank 3x45s\".") },
    },
    ({ notes }) =>
      user(
        `Log this workout in Credo: ${notes}\n\nUse get_profile for my units, search_exercises to find each exercise id, then show me what you will log ` +
          "(exercise, sets, weights) and wait for my OK before calling log_workout. Tell me about any PRs it sets.",
      ),
  );
}
