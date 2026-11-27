import { revokeOauthToken } from "@/server/mcp/oauth";
import { handleOauth, limitByIp, oauthJson, oauthPreflight, readOauthBody } from "@/server/mcp/oauth-http";

/** RFC 7009 token revocation. Unknown tokens still answer 200. */
export async function POST(request: Request) {
  return handleOauth(async () => {
    await limitByIp(request, "revoke", 60, 60_000);
    await revokeOauthToken(await readOauthBody(request));
    return oauthJson({});
  });
}

export async function OPTIONS() {
  return oauthPreflight();
}
