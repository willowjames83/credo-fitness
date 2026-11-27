import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { setupTestDatabase, teardownTestDatabase } from "./test/pg";

/**
 * Account and session hardening through the real Better Auth route: CSRF on state-changing
 * endpoints, cookie flags, no caching of session answers, and a fresh session on every sign-in.
 */

const reachable = await setupTestDatabase();
afterAll(teardownTestDatabase);

const ORIGIN = "http://localhost:3202";

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

describe.skipIf(!reachable)("accounts and sessions", () => {
  it("refuses cross-site state changes, never caches session answers, and rotates the session on sign-in", async () => {
    const auth = await import("@/app/api/auth/[...all]/route");
    const account = await import("@/app/api/account/route");
    const email = `acct.${randomUUID().slice(0, 10)}@example.com`;
    const password = "correct horse battery";

    const signUp = await auth.POST(post("/api/auth/sign-up/email", { email, password, name: "" }));
    expect(signUp.status).toBe(200);
    expect(signUp.headers.get("cache-control")).toMatch(/no-store/);
    const setCookie = signUp.headers.getSetCookie().join("\n");
    expect(setCookie).toMatch(/credo\.session_token=[^;]+;.*HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const cookie = cookieOf(signUp);

    // A signed-in user's session answer is not cacheable.
    const session = await auth.GET(new Request(`${ORIGIN}/api/auth/get-session`, { headers: { cookie } }));
    expect(session.status).toBe(200);
    expect(session.headers.get("cache-control")).toMatch(/no-store/);

    // Cross-site password change and sign-out are refused even with the cookie.
    const evilChange = await auth.POST(
      post("/api/auth/change-password", { currentPassword: password, newPassword: "another long password" }, { cookie, origin: "https://evil.example" }),
    );
    expect(evilChange.status).toBe(403);
    const evilSignOut = await auth.POST(post("/api/auth/sign-out", {}, { cookie, origin: "https://evil.example" }));
    expect(evilSignOut.status).toBe(403);
    // Account deletion: cross-site, and without any Origin / Sec-Fetch-Site, is refused.
    const del = (headers: Record<string, string>) =>
      account.DELETE(
        new Request(`${ORIGIN}/api/account`, {
          method: "DELETE",
          headers: { "content-type": "application/json", cookie, ...headers },
          body: JSON.stringify({ password, confirm: "DELETE" }),
        }),
      );
    expect((await del({ origin: "https://evil.example" })).status).toBe(403);
    expect((await del({})).status).toBe(403);
    expect((await del({ "sec-fetch-site": "cross-site" })).status).toBe(403);

    // Every sign-in creates a new session token (no fixation of a pre-set one).
    const signIn = await auth.POST(post("/api/auth/sign-in/email", { email, password }, { cookie }));
    expect(signIn.status).toBe(200);
    expect(cookieOf(signIn)).not.toBe(cookie);

    // Wrong password and unknown email answer the same way.
    const wrong = await auth.POST(post("/api/auth/sign-in/email", { email, password: "not the password" }));
    const unknown = await auth.POST(post("/api/auth/sign-in/email", { email: `nobody.${randomUUID()}@example.com`, password }));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());

    // Disabled flows (email change, reset, Better Auth's own delete) are not reachable.
    for (const path of ["/api/auth/delete-user", "/api/auth/change-email", "/api/auth/request-password-reset", "/api/auth/update-user"]) {
      const res = await auth.POST(post(path, { email, password, newEmail: "x@example.com" }, { cookie }));
      expect(res.status, path).toBeGreaterThanOrEqual(400);
      expect(res.status, path).toBeLessThan(500);
    }
  });
});
