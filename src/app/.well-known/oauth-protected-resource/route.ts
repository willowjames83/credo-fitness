import { protectedResourceMetadata } from "@/server/mcp/oauth";
import { oauthJson, oauthPreflight } from "@/server/mcp/oauth-http";
import { mcpUrls } from "@/server/mcp/urls";

/** RFC 9728 protected resource metadata for `/api/mcp` (root form, for clients that probe it). */
export async function GET(request: Request) {
  return oauthJson(protectedResourceMetadata(mcpUrls(request)));
}

export async function OPTIONS() {
  return oauthPreflight();
}
