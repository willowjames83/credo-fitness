import { z } from "zod";
import { verifyUserPassword } from "@/server/account";
import { getAuth } from "@/server/auth";
import { getFeatures } from "@/server/env";
import { HttpError, accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { RATE_LIMITS, enforceRateLimit } from "@/server/rate-limit";
import { deleteAccount } from "@/server/records";
import { requireUser } from "@/server/session";

const deleteSchema = z.strictObject({
  password: z.string().min(1).max(256),
  /** The user typed this to confirm. */
  confirm: z.literal("DELETE"),
});

/**
 * `DELETE /api/account` `{ password, confirm: "DELETE" }` — deletes the signed-in user's account
 * and every server-side record. Local data on devices is not touched (the client decides).
 */
export async function DELETE(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    await enforceRateLimit(`account-delete:${user.id}`, RATE_LIMITS.accountDelete);
    const parsed = deleteSchema.safeParse(await readJson(request, 4_096));
    if (!parsed.success) {
      throw new HttpError(400, "invalid_request", { message: "Type DELETE and enter your password to confirm." });
    }
    if (!(await verifyUserPassword(user.id, parsed.data.password))) {
      throw new HttpError(403, "invalid_request", { message: "That password is not correct." });
    }

    // Sign out first (expires the cookie), then remove the user and everything that cascades.
    const auth = getAuth()!;
    const signOut = await auth.api.signOut({ headers: request.headers, asResponse: true });
    await deleteAccount(user.id);

    const response = json({ deleted: true });
    for (const cookie of signOut.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
    return response;
  });
}
