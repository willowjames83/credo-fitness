import { userCan } from "../billing/entitlements";
import { HttpError } from "../http";

/**
 * MCP is a Pro feature. `assertMcpAllowed` is the one gate, used for every tool call, OAuth
 * consent, every OAuth token issuance (code exchange and refresh) and personal access token
 * creation. With billing off every user passes and nothing touches the database.
 *
 * Authentication itself (`authenticateMcpRequest`) does not check the plan on purpose: a Free
 * user's client can still connect and list tools, and the first tool call answers with an
 * upgrade message the model relays, instead of the client looping on an opaque HTTP error.
 */

export const MCP_UPGRADE_PATH = "/app/you/plan";

/** What the model (and the consent screen) tells a user whose plan does not include MCP. */
export function mcpUpgradeMessage(origin?: string): string {
  const where = origin ? `${origin}${MCP_UPGRADE_PATH}` : "Credo → You → Plan";
  return (
    "Connecting Claude to Credo is part of Credo Pro, and this account is on the Free plan (or its Pro trial has ended). " +
    `Upgrade at ${where}, then try again: this connection works as soon as Pro is active. ` +
    "Everything already logged stays available in the Credo app on any plan."
  );
}

/** The 402 for MCP: the shape of `paymentRequired("mcp")`, with an MCP-specific message. */
export function mcpUpgradeRequired(origin?: string): HttpError {
  return new HttpError(402, "payment_required", {
    feature: "mcp",
    message: mcpUpgradeMessage(origin),
    upgradeUrl: MCP_UPGRADE_PATH,
  });
}

/** Whether the user's plan includes MCP access. */
export function mcpAllowed(userId: string): Promise<boolean> {
  return userCan(userId, "mcp");
}

/** Throws `mcpUpgradeRequired()` (402) unless the user's plan includes MCP access. */
export async function assertMcpAllowed(userId: string, origin?: string): Promise<void> {
  if (!(await mcpAllowed(userId))) throw mcpUpgradeRequired(origin);
}
