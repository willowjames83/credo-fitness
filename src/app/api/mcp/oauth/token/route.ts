import { exchangeToken } from "@/server/mcp/oauth";
import { handleOauth, limitByIp, oauthJson, oauthPreflight, readOauthBody } from "@/server/mcp/oauth-http";
import { mcpUrls } from "@/server/mcp/urls";

/** Token endpoint: `authorization_code` (PKCE S256) and `refresh_token` grants. */
export async function POST(request: Request) {
  return handleOauth(async () => {
    await limitByIp(request, "token", 60, 60_000);
    return oauthJson(await exchangeToken(await readOauthBody(request), mcpUrls(request)));
  });
}

export async function OPTIONS() {
  return oauthPreflight();
}
