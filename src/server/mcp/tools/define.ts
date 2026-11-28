import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { ToolContext } from "../context";
import { scopeAllows } from "../tokens";

/**
 * One way to declare a Credo MCP tool: Zod input and output shapes, annotations, the scope it
 * needs, and a handler that returns structured content plus a short text rendering.
 *
 * Handlers throw `ToolFailure` for user-facing problems (unknown id, bad combination of
 * inputs); the message is shown to the model as a tool error (`isError: true`). Anything else
 * becomes a generic error and is logged server-side.
 */

export class ToolFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolFailure";
  }
}

export interface ToolOutput {
  structured: Record<string, unknown>;
  /** Concise human/model-readable summary. Keep it short; the structure carries the detail. */
  text: string;
}

type Shape = z.ZodRawShape;

export interface ToolDefinition<I extends Shape = Shape> {
  name: string;
  title: string;
  description: string;
  input: I;
  /** Top-level output fields (loose: extra fields are allowed). */
  output: Shape;
  kind: "read" | "write";
  annotations?: Omit<ToolAnnotations, "title" | "readOnlyHint">;
  run: (args: z.infer<z.ZodObject<I>>, ctx: ToolContext) => Promise<ToolOutput>;
}

export function defineTool<I extends Shape>(def: ToolDefinition<I>): ToolDefinition<I> {
  return def;
}

/** Tool calls one HTTP request (a JSON-RPC batch) may make. */
export const MAX_TOOL_CALLS_PER_REQUEST = 10;

/** The longest text rendering a tool returns; longer ones are cut with a note. */
export const MAX_TEXT_CHARS = 12_000;

function clip(text: string): string {
  return text.length <= MAX_TEXT_CHARS ? text : `${text.slice(0, MAX_TEXT_CHARS)}\n… (truncated; the structured result has everything)`;
}

export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

export const READ_ONLY_MESSAGE =
  "This connection is read-only, so Credo can't save anything through it. To log from Claude, create a token with " +
  "\"Read and write\" access in Credo → You → Connect Claude (or reconnect and allow writing).";

export function registerTool(server: McpServer, def: ToolDefinition, ctx: ToolContext): void {
  const annotations: ToolAnnotations = {
    title: def.title,
    readOnlyHint: def.kind === "read",
    openWorldHint: false,
    ...(def.kind === "read" ? { idempotentHint: true, destructiveHint: false } : {}),
    ...def.annotations,
  };
  server.registerTool(
    def.name,
    {
      title: def.title,
      description: def.description,
      inputSchema: def.input,
      outputSchema: z.looseObject(def.output),
      annotations,
    },
    (async (args: Record<string, unknown>) => {
      // The rate limit counts HTTP requests; a batch must not multiply what one request may do.
      if (++ctx.calls > MAX_TOOL_CALLS_PER_REQUEST) {
        return toolError(`At most ${MAX_TOOL_CALLS_PER_REQUEST} tool calls per request. Send the rest in another request.`);
      }
      try {
        // MCP is a Pro feature: every tool call checks the plan (cached per request).
        const upgrade = await ctx.entitlementProblem();
        if (upgrade) return toolError(upgrade);
        if (def.kind === "write" && !scopeAllows(ctx.principal.scope, "read_write")) return toolError(READ_ONLY_MESSAGE);
        const out = await def.run(args as never, ctx);
        return { content: [{ type: "text", text: clip(out.text) }], structuredContent: out.structured };
      } catch (error) {
        if (error instanceof ToolFailure) return toolError(error.message);
        console.error(`[credo] MCP tool ${def.name} failed`, error);
        return toolError("Credo hit an unexpected error running this tool. Try again; if it keeps failing, the issue is on Credo's side.");
      }
    }) as never,
  );
}
