import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEnv } from "../env";
import { createFakeMailer } from "./fake";
import { getMailer, sendMail, setMailerForTests } from ".";
import { passwordResetMail } from "./messages";
import { createResendMailer } from "./resend";

const TOKEN = "tok_secret_123";
const mail = passwordResetMail({
  to: "riley@example.com",
  url: `https://credo.example/reset-password#token=${TOKEN}`,
  minutes: 30,
});
const KEYS = { RESEND_API_KEY: "re_key", CREDO_MAIL_FROM: "Credo <hello@credo.example>" };

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args.join(" ")));
  }
});
afterEach(() => {
  setMailerForTests(undefined);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const expectNoSecrets = () => {
  expect(logged.join("\n")).not.toContain(TOKEN);
  expect(logged.join("\n")).not.toContain("riley@example.com");
};

describe("which mailer runs", () => {
  it("needs both the key and the sender", () => {
    expect(getMailer(getEnv({ NODE_ENV: "production", ...KEYS }))).not.toBeNull();
    expect(getMailer(getEnv({ NODE_ENV: "production", RESEND_API_KEY: "re_key" }))).toBeNull();
    expect(getMailer(getEnv({ NODE_ENV: "production", CREDO_MAIL_FROM: KEYS.CREDO_MAIL_FROM }))).toBeNull();
    expect(getMailer(getEnv({ NODE_ENV: "test" }))).toBeNull();
  });

  it.each(["hello@credo.example", " Credo <hello@credo.example> ", "Credo Fitness <hello@mail.credo.example>"])(
    "accepts the sender %s",
    (from) => expect(getEnv({ CREDO_MAIL_FROM: from }).CREDO_MAIL_FROM).toBe(from),
  );

  it.each(["Credo", "hello@credo", "Credo <hello>", "a@b.co\nBcc: x@y.co", "a@b.co, c@d.co"])(
    "treats the sender %j as unset",
    (from) => {
      expect(getEnv({ CREDO_MAIL_FROM: from }).CREDO_MAIL_FROM).toBeUndefined();
      expect(logged.join()).toContain("CREDO_MAIL_FROM");
    },
  );

  it("logs instead of sending in development, with the link", async () => {
    const mailer = getMailer(getEnv({ NODE_ENV: "development" }))!;
    vi.stubEnv("NODE_ENV", "development");
    await mailer.send(mail);
    expect(logged[0]).toBe('[credo] Mail is not configured. Would send "Reset your Credo password".');
    expect(logged.join("\n")).toContain(TOKEN);
  });
});

describe("sendMail", () => {
  it("sends through the configured mailer", async () => {
    const fake = createFakeMailer();
    setMailerForTests(fake);
    expect(await sendMail(mail)).toBe(true);
    expect(fake.sent).toEqual([mail]);
  });

  it("without a mailer answers false and logs neither the address nor the link", async () => {
    setMailerForTests(null);
    expect(await sendMail(mail)).toBe(false);
    expect(logged).toEqual(['[credo] Mail is not configured: "password-reset" was not sent.']);
  });

  it("never throws, and keeps an unexpected error's text out of the logs", async () => {
    const fake = createFakeMailer();
    fake.failWith = new Error(`could not send ${TOKEN} to riley@example.com`);
    setMailerForTests(fake);
    expect(await sendMail(mail)).toBe(false);
    expect(logged).toEqual(['[credo] Mail "password-reset" failed: unexpected error']);
  });
});

describe("Resend", () => {
  const resend = (timeoutMs?: number) => createResendMailer({ apiKey: "re_key", from: KEYS.CREDO_MAIL_FROM, timeoutMs });

  it("posts one plain mail with the key", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ id: "1" }));
    vi.stubGlobal("fetch", fetchMock);
    await resend().send(mail);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_key");
    expect(JSON.parse(String(init.body))).toEqual({
      from: "Credo <hello@credo.example>",
      to: ["riley@example.com"],
      subject: "Reset your Credo password",
      text: mail.text,
      html: mail.html,
    });
  });

  it("logs a refusal by status and name only (Resend's message can quote the recipient)", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ name: "validation_error", message: "Cannot send to riley@example.com" }, { status: 403 }),
    );
    setMailerForTests(resend());
    expect(await sendMail(mail)).toBe(false);
    expect(logged).toEqual(['[credo] Mail "password-reset" failed: Resend answered 403 validation_error']);
    expectNoSecrets();
  });

  it("gives up after the timeout, and when the network is down", async () => {
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))),
    );
    setMailerForTests(resend(20));
    expect(await sendMail(mail)).toBe(false);
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await sendMail(mail)).toBe(false);
    expect(logged).toEqual([
      '[credo] Mail "password-reset" failed: no answer from Resend in 20 ms',
      '[credo] Mail "password-reset" failed: Resend is unreachable',
    ]);
  });
});

describe("the password reset mail", () => {
  it("has the link in both versions, escaped in the HTML", () => {
    const m = passwordResetMail({ to: "a@b.co", url: 'https://x.example/?a=1&b="2"', minutes: 30 });
    expect(m.text).toContain('https://x.example/?a=1&b="2"');
    expect(m.html).toContain('href="https://x.example/?a=1&amp;b=&quot;2&quot;"');
    expect(m.text).toContain("expires in 30 minutes");
  });
});
