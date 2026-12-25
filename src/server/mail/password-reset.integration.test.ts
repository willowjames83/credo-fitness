import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireDb } from "../db";
import { user, verification } from "../db/schema/auth";
import { resetEnvForTests } from "../env";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { createFakeMailer } from "./fake";
import { setMailerForTests } from ".";

/** The whole reset flow through the real Better Auth route and Postgres, with a fake mailer. */

// `/api/features` waits for a request; route handlers run without one here.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));

const reachable = await setupTestDatabase();
afterAll(teardownTestDatabase);

const ORIGIN = "http://localhost:3202";
const OLD = "correct horse battery";
const NEW = "a brand new password";

let mailer = createFakeMailer();
/** Each test is its own client, so the per-IP limits never mix. */
let ip = "";

beforeEach(() => {
  mailer = createFakeMailer();
  setMailerForTests(mailer);
  ip = `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
});
afterEach(() => {
  setMailerForTests(undefined);
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function call(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const auth = await import("@/app/api/auth/[...all]/route");
  const init = { headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": ip, ...headers } };
  const url = `${ORIGIN}/api/auth${path}`;
  return body === undefined
    ? auth.GET(new Request(url, init))
    : auth.POST(new Request(url, { ...init, method: "POST", body: JSON.stringify(body) }));
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

async function signUp() {
  const email = `reset.${randomUUID().slice(0, 10)}@example.com`;
  const res = await call("/sign-up/email", { email, password: OLD, name: "" });
  expect(res.status).toBe(200);
  const { user } = (await res.json()) as { user: { id: string } };
  return { id: user.id, email, cookie: cookieOf(res) };
}

const signIn = (email: string, password: string) => call("/sign-in/email", { email, password });
const ask = (email: string) => call("/request-password-reset", { email });
const reset = (token: string, newPassword = NEW) => call("/reset-password", { token, newPassword });

/** The mail goes out after the answer: wait for the `n`th and take the token from its link. */
async function mailedToken(n = 1): Promise<string> {
  await vi.waitFor(() => expect(mailer.sent).toHaveLength(n));
  const url = new URL(mailer.sent[n - 1]!.text.match(/https?:\S+/)![0]);
  expect(url.origin + url.pathname + url.search).toBe(`${ORIGIN}/reset-password`);
  return new URLSearchParams(url.hash.slice(1)).get("token")!;
}

describe.skipIf(!reachable)("password reset", () => {
  it("mails a link that sets a new password once and signs every session out", async () => {
    const account = await signUp();
    const second = cookieOf(await signIn(account.email, OLD));

    expect((await ask(`  ${account.email.toUpperCase()} `)).status).toBe(200);
    const token = await mailedToken();
    expect(mailer.sent[0]!.to).toBe(account.email);
    // Only a digest of the token is stored.
    const rows = await requireDb().select().from(verification).where(eq(verification.value, account.id));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);

    expect((await reset(token)).status).toBe(200);
    for (const cookie of [account.cookie, second]) {
      expect(await (await call("/get-session", undefined, { cookie })).json()).toBeNull();
    }
    expect((await signIn(account.email, OLD)).status).toBe(401);
    expect((await signIn(account.email, NEW)).status).toBe(200);

    // Used: refused, and the password stays.
    const again = await reset(token, "yet another password");
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ code: "INVALID_TOKEN" });
    expect((await signIn(account.email, NEW)).status).toBe(200);
  });

  it("using one link ends the others", async () => {
    const account = await signUp();
    await ask(account.email);
    const first = await mailedToken(1);
    await ask(account.email);
    const second = await mailedToken(2);
    expect((await reset(second)).status).toBe(200);
    expect((await reset(first, "from the older mail")).status).toBe(400);
  });

  it("a link expires after 30 minutes", async () => {
    const account = await signUp();
    const before = Date.now();
    await ask(account.email);
    const token = await mailedToken();
    const db = requireDb();
    const [row] = await db.select().from(verification).where(eq(verification.value, account.id));
    const minutes = (row!.expiresAt.getTime() - before) / 60_000;
    expect(minutes).toBeGreaterThan(29.9);
    expect(minutes).toBeLessThan(30.5);

    await db.update(verification).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(verification.id, row!.id));
    const res = await reset(token);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_TOKEN" });
    expect((await signIn(account.email, OLD)).status).toBe(200);
  });

  it("answers the same for an unknown address, and sends nothing", async () => {
    const account = await signUp();
    const known = await ask(account.email);
    const unknown = await ask(`nobody.${randomUUID()}@example.com`);
    expect(unknown.status).toBe(known.status);
    expect(await unknown.text()).toBe(await known.text());
    expect([...unknown.headers.keys()].sort()).toEqual([...known.headers.keys()].sort());
    await mailedToken(1);
    expect(mailer.sent.map((m) => m.to)).toEqual([account.email]);
  });

  it("answers before the mail is sent, and the same when sending fails", async () => {
    const account = await signUp();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let release = () => {};
    setMailerForTests({
      send: () => new Promise((_, reject) => (release = () => reject(new Error(`to ${account.email}`)))),
    });
    expect((await ask(account.email)).status).toBe(200);
    await vi.waitFor(() => {
      release();
      expect(log).toHaveBeenCalledWith('[credo] Mail "password-reset" failed: unexpected error');
    });
    log.mockRestore();
  });

  it("refuses a short password without spending the link, and a made-up token", async () => {
    const account = await signUp();
    await ask(account.email);
    const token = await mailedToken();
    expect((await reset(token, "short")).status).toBe(400);
    expect((await reset("not-a-token")).status).toBe(400);
    expect((await reset(token)).status).toBe(200);
  });

  it("is limited per address like sign-in, and to three mails per account", async () => {
    const account = await signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await ask(account.email)).status);
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
    await mailedToken(3);
    await new Promise((r) => setTimeout(r, 100));
    expect(mailer.sent).toHaveLength(3);
    const guesses: number[] = [];
    for (let i = 0; i < 11; i++) guesses.push((await reset(`guess-${i}`)).status);
    expect(guesses).toEqual([...Array(10).fill(400), 429]);
  });

  it("ignores a redirect the caller asks for", async () => {
    const account = await signUp();
    const evil = await call("/request-password-reset", { email: account.email, redirectTo: "https://evil.example/" });
    expect(evil.status).toBe(403);
    await call("/request-password-reset", { email: account.email, redirectTo: "/app" });
    await mailedToken(); // asserts the link's address
  });

  it("is off without a mailer, and in production without a configured address", async () => {
    const { passwordResetAvailable } = await import("../auth");
    const features = async () => (await (await import("@/app/api/features/route")).GET()).json();
    expect(await features()).toMatchObject({ accounts: true, mail: true });

    setMailerForTests(null);
    expect(await features()).toMatchObject({ accounts: true, mail: false });
    expect((await ask("someone@example.com")).status).toBe(404);
    expect((await reset("any")).status).toBe(404);

    setMailerForTests(mailer);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    resetEnvForTests();
    expect(passwordResetAvailable()).toBe(false);
  });

  it("leaves nothing behind for a deleted account", async () => {
    const account = await signUp();
    await ask(account.email);
    const token = await mailedToken();
    await requireDb().delete(user).where(eq(user.id, account.id));
    expect((await reset(token)).status).toBe(400);
  });
});
