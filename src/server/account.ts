import { getAuth } from "./auth";
import { accountsDisabled } from "./http";

/**
 * Check a user's password (for destructive actions such as account deletion). Constant-time
 * hash comparison by Better Auth; `false` when the user has no password credential.
 */
export async function verifyUserPassword(userId: string, password: string): Promise<boolean> {
  const auth = getAuth();
  if (!auth) throw accountsDisabled();
  const ctx = await auth.$context;
  const accounts = await ctx.internalAdapter.findAccounts(userId);
  const credential = accounts.find((a) => a.providerId === "credential" && a.password);
  if (!credential?.password) {
    // Spend comparable time so the answer does not reveal whether a credential exists.
    await ctx.password.hash(password);
    return false;
  }
  return ctx.password.verify({ hash: credential.password, password });
}
