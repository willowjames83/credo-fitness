import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json } from "@/server/http";
import { revokeOauthConnection } from "@/server/mcp/oauth";
import { requireUser } from "@/server/session";

/** `DELETE /api/mcp/oauth/connections/:id` — disconnect an OAuth client (revokes all its tokens). */
export async function DELETE(request: Request, ctx: RouteContext<"/api/mcp/oauth/connections/[id]">) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    const { id } = await ctx.params;
    if (!(await revokeOauthConnection(user.id, id.slice(0, 128)))) throw new HttpError(404, "not_found");
    return json({ revoked: true });
  });
}
