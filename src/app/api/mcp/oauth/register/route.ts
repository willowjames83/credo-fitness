import { registerClient } from "@/server/mcp/oauth";
import { handleOauth, limitByIp, oauthJson, oauthPreflight, readOauthBody } from "@/server/mcp/oauth-http";

/** RFC 7591 dynamic client registration (public clients only). 20 registrations per hour per IP. */
export async function POST(request: Request) {
  return handleOauth(async () => {
    await limitByIp(request, "register", 20, 60 * 60_000);
    return oauthJson(await registerClient(await readOauthBody(request)), 201);
  });
}

export async function OPTIONS() {
  return oauthPreflight();
}
