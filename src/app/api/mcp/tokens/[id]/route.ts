import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json } from "@/server/http";
import { revokeToken } from "@/server/mcp/tokens";
import { requireUser } from "@/server/session";

/** `DELETE /api/mcp/tokens/:id` — revoke one of the signed-in user's personal access tokens. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/mcp/tokens/[id]">) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    const { id } = await ctx.params;
    if (!(await revokeToken(user.id, id.slice(0, 128)))) throw new HttpError(404, "not_found");
    return json({ revoked: true });
  });
}
