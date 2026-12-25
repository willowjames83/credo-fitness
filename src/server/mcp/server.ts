import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import pkg from "../../../package.json";
import type { McpPrincipal } from "./auth";
import { ToolContext } from "./context";
import { registerPrompts } from "./prompts";
import { registerTool, type ToolDefinition } from "./tools/define";
import { EXERCISE_TOOLS } from "./tools/exercises";
import { OVERVIEW_TOOLS } from "./tools/overview";
import { PILLAR_TOOLS } from "./tools/pillars";
import { PROGRAM_READ_TOOLS } from "./tools/programs";
import { TRAINING_TOOLS } from "./tools/training";
import { WRITE_TOOLS } from "./tools/write";
import { appOrigin } from "./urls";

export const MCP_SERVER_NAME = "credo";
export const MCP_SERVER_VERSION = pkg.version;

export const MCP_INSTRUCTIONS = `Credo is a longevity fitness app. This server gives you the signed-in user's own Credo data — nobody else's — and lets you log training for them.

Credo scores four pillars and combines them into one Credo Score (0–100): strength 35%, cardio 35%, stability 15%, nutrition 15%. Pillars without data are left out and the rest re-weighted. A null score means "not enough data yet" (Credo shows —); never invent a number. Every score is computed from logged records, so get_scores explains itself through its components.
- Strength: 8 subscores from estimated 1RMs (Epley) and tests vs age/sex standards.
- Cardio: weekly Zone 2+ minutes vs target, session frequency, 4-week consistency, VO₂ max percentile.
- Stability: warm-ups, core work, single-leg/balance work, mobility practice.
- Nutrition is protein only: daily grams vs a target. Credo has no calories, macros or food diary — don't offer them; when the user describes food, estimate the protein grams and say so.

Units: Credo stores SI (kg, m, s, cm). Tools speak the user's units (profile setting, from get_profile) for weights and distances, unless you pass \`unit\` / \`distance_unit\`. Carry distances and set distances are metres. Times are ISO 8601 (UTC). For day-based inputs pass the user's local date (YYYY-MM-DD), or their IANA \`timezone\` (e.g. America/New_York) where a tool offers it; otherwise "today" means the server's calendar day, which may not be the user's.

Good habits: start with get_profile (units, goal) and get_scores. Use search_exercises to find exercise ids before logging or building a program. Before a write, make sure the details are right; confirm anything you had to guess. Everything you write syncs to the user's devices on their next sync. delete_record can undo records created through Claude in the last 24 hours, nothing else. If the connection is read-only, write tools say so — tell the user how to allow writing instead of retrying.`;

export const ALL_TOOLS: ToolDefinition[] = [
  ...OVERVIEW_TOOLS,
  ...TRAINING_TOOLS,
  ...PROGRAM_READ_TOOLS,
  ...PILLAR_TOOLS,
  ...EXERCISE_TOOLS,
  ...WRITE_TOOLS,
] as ToolDefinition[];

/** A fresh server for one request (stateless transport), bound to the authenticated principal. */
export function createCredoMcpServer(principal: McpPrincipal, now: number = Date.now(), origin?: string): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, title: "Credo", version: MCP_SERVER_VERSION, websiteUrl: origin ?? appOrigin() },
    { instructions: MCP_INSTRUCTIONS, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } } },
  );
  const ctx = new ToolContext(principal, now, origin);
  for (const tool of ALL_TOOLS) registerTool(server, tool, ctx);
  registerPrompts(server);
  return server;
}
