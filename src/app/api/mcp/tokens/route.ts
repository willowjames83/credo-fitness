import { z } from "zod";
import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { listOauthConnections } from "@/server/mcp/oauth";
import { TOKEN_LIMITS, TokenLimitError, createToken, listTokens } from "@/server/mcp/tokens";
import { enforceRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";

/**
 * Personal access tokens and OAuth connections of the signed-in user (You → Connect Claude).
 *   GET  → { tokens, connections }
 *   POST { name, scope, expiresInDays? } → { token (shown once), summary }
 */
export async function GET(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    const user = await requireUser(request);
    const [tokens, connections] = await Promise.all([listTokens(user.id), listOauthConnections(user.id)]);
    return json({ tokens, connections });
  });
}

const createSchema = z.strictObject({
  name: z.string().trim().min(1).max(TOKEN_LIMITS.nameMax),
  scope: z.enum(["read", "read_write"]),
  expiresInDays: z.number().int().min(1).max(TOKEN_LIMITS.maxExpiryDays).nullable().optional(),
});

export async function POST(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    await enforceRateLimit(`mcp-token-create:${user.id}`, { windowMs: 60 * 60_000, max: 20 });
    const parsed = createSchema.safeParse(await readJson(request, 4_096));
    if (!parsed.success) {
      throw new HttpError(400, "invalid_request", { message: `Give the token a name (up to ${TOKEN_LIMITS.nameMax} characters) and an access level.` });
    }
    const now = Date.now();
    const { name, scope, expiresInDays } = parsed.data;
    try {
      const created = await createToken(user.id, { name, scope, expiresAt: expiresInDays ? now + expiresInDays * 86_400_000 : null }, now);
      return json(created, { status: 201 });
    } catch (error) {
      if (error instanceof TokenLimitError) throw new HttpError(409, "invalid_request", { message: error.message });
      throw error;
    }
  });
}
