import { z } from "zod";
import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { assertMcpAllowed, mcpAllowed, mcpUpgradeMessage, MCP_UPGRADE_PATH } from "@/server/mcp/entitlement";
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

/** What the consent screen shows as the place the browser returns to. */
function redirectTarget(uri: string): { host: string; scheme: string } {
  try {
    const u = new URL(uri);
    const scheme = u.protocol.replace(/:$/, "");
    return { host: scheme === "http" || scheme === "https" ? u.host : scheme, scheme };
  } catch {
    return { host: uri.slice(0, 200), scheme: "" };
  }
}

/**
 * Backend of the consent screen (`/oauth/authorize`), same-origin and cookie-authenticated:
 * - `inspect`: validate the authorization request and describe the client (no session needed).
 *   `{ client: { name, uri, verified: false }, redirectHost, redirectScheme, requestedScope, user,
 *   entitlement }`, or `{ fatal }`.
 * - `approve`: the signed-in user consents with a scope → `{ redirectTo }` carrying the code.
 *   402 `payment_required` (with an upgrade `message`) when the plan does not include MCP.
 * - `deny`: → `{ redirectTo }` carrying `error=access_denied`.
 *
 * Nothing here redirects the browser to the client unless the signed-in user pressed Allow or
 * Cancel on a valid request: an unknown client, an unregistered redirect URI and an invalid
 * request from a registered client all answer `{ fatal }` (open registration means a "registered"
 * redirect URI can be anyone's, so error redirects without user involvement would be an open
 * redirector — RFC 9700 §4.11.2).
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
      if (checked.kind === "redirect_error") return json({ fatal: checked.message, user: user ? { email: user.email } : null });
      const target = redirectTarget(checked.redirectUri);
      const allowed = user ? await mcpAllowed(user.id) : null;
      return json({
        // Self-declared by whoever registered the client: never proof of who it is.
        client: { name: checked.client.name, uri: checked.client.clientUri, verified: false },
        redirectHost: target.host,
        redirectScheme: target.scheme,
        requestedScope: checked.requestedScope,
        user: user ? { email: user.email } : null,
        entitlement:
          allowed === null
            ? null
            : { allowed, message: allowed ? null : mcpUpgradeMessage(urls.origin), upgradeUrl: MCP_UPGRADE_PATH },
      });
    }

    const user = await requireUser(request);
    await enforceRateLimit(`oauth-consent:${user.id}`, { windowMs: 60_000, max: 20 });
    if (checked.kind === "fatal") throw new HttpError(400, "invalid_request", { message: checked.error });
    if (checked.kind === "redirect_error") throw new HttpError(400, "invalid_request", { message: checked.message });
    if (action === "deny") return json({ redirectTo: denyAuthorization(checked, urls) });
    await assertMcpAllowed(user.id, urls.origin);
    return json({ redirectTo: await approveAuthorization(user.id, checked, scope ?? checked.requestedScope, urls) });
  });
}
