import { authorizationServerMetadata } from "@/server/mcp/oauth";
import { oauthJson, oauthPreflight } from "@/server/mcp/oauth-http";
import { mcpUrls } from "@/server/mcp/urls";

/** RFC 8414 authorization server metadata (issuer = the app origin). */
export async function GET(request: Request) {
  return oauthJson(authorizationServerMetadata(mcpUrls(request)));
}

export async function OPTIONS() {
  return oauthPreflight();
}
