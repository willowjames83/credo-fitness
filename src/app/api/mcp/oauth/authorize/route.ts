import { z } from "zod";
import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import {
  approveAuthorization,
  authorizationRequestSchema,
  checkAuthorizationRequest,
  denyAuthorization,
  toAuthorizationRequest,
} from "@/server/mcp/oauth";
import { enforceRateLimit } from "@/server/rate-limit";
import { getSessionUser, requireUser } from "@/server/session";
import { mcpUrls } from "@/server/mcp/urls";

const bodySchema = z.strictObject({
  action: z.enum(["inspect", "approve", "deny"]),
  request: authorizationRequestSchema,
  scope: z.enum(["read", "read_write"]).optional(),
});

/**
 * Backend of the consent screen (`/oauth/authorize`), same-origin and cookie-authenticated:
 * - `inspect`: validate the authorization request and describe the client (no session needed).
 * - `approve`: the signed-in user consents with a scope → `{ redirectTo }` carrying the code.
 * - `deny`: → `{ redirectTo }` carrying `error=access_denied`.
 * Invalid clients or redirect URIs never produce a redirect (`{ fatal }`).
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const parsed = bodySchema.safeParse(await readJson(request, 16_384));
    if (!parsed.success) throw new HttpError(400, "invalid_request", { message: "Malformed authorization request." });
    const { action, scope } = parsed.data;
    const urls = mcpUrls(request);
    const checked = await checkAuthorizationRequest(toAuthorizationRequest(parsed.data.request), urls);

    if (action === "inspect") {
      const user = await getSessionUser(request);
      if (checked.kind === "fatal") return json({ fatal: checked.error, user: user ? { email: user.email } : null });
      if (checked.kind === "redirect_error") return json({ redirectTo: checked.redirectTo });
      let redirectHost = checked.redirectUri;
      try {
        const u = new URL(checked.redirectUri);
        redirectHost = u.protocol === "http:" || u.protocol === "https:" ? u.host : u.protocol.replace(/:$/, "");
      } catch {
        // keep the raw value
      }
      return json({
        client: { name: checked.client.name, uri: checked.client.clientUri },
        redirectHost,
        requestedScope: checked.requestedScope,
        user: user ? { email: user.email } : null,
      });
    }

    const user = await requireUser(request);
    await enforceRateLimit(`oauth-consent:${user.id}`, { windowMs: 60_000, max: 20 });
    if (checked.kind === "fatal") throw new HttpError(400, "invalid_request", { message: checked.error });
    if (checked.kind === "redirect_error") return json({ redirectTo: checked.redirectTo });
    if (action === "deny") return json({ redirectTo: denyAuthorization(checked, urls) });
    return json({ redirectTo: await approveAuthorization(user.id, checked, scope ?? checked.requestedScope, urls) });
  });
}
