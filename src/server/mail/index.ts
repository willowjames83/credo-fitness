import { after } from "next/server";
import { getEnv, isProduction, type ServerEnv } from "../env";
import { MailError, type Mail, type Mailer } from "./mailer";
import { createResendMailer } from "./resend";

/**
 * Outgoing mail. Which sender this server uses is resolved at request time, never at import:
 *
 * - `RESEND_API_KEY` and `CREDO_MAIL_FROM` both set → Resend.
 * - neither, under `next dev` → the console: the mail is logged, not sent, so flows that need a
 *   link work without a provider.
 * - otherwise → `null`: mail is off, and so is everything that depends on it (password reset).
 *
 * Only mail that someone asked for a moment ago goes through here (today: the password reset).
 */

/** Logs instead of sending. The text (and so the link) is printed outside production only. */
const consoleMailer: Mailer = {
  async send(mail) {
    console.info(`[credo] Mail is not configured. Would send "${mail.subject}".`);
    if (!isProduction()) console.info(mail.text);
  },
};

const holder = globalThis as typeof globalThis & { __credoMailerOverride?: Mailer | null };

export function getMailer(env: ServerEnv = getEnv()): Mailer | null {
  if (holder.__credoMailerOverride !== undefined) return holder.__credoMailerOverride;
  if (env.RESEND_API_KEY && env.CREDO_MAIL_FROM) {
    return createResendMailer({ apiKey: env.RESEND_API_KEY, from: env.CREDO_MAIL_FROM.trim() });
  }
  return env.NODE_ENV === "development" ? consoleMailer : null;
}

/** Tests: force a mailer (`null` = mail off), or `undefined` to go back to the environment. */
export function setMailerForTests(mailer: Mailer | null | undefined): void {
  holder.__credoMailerOverride = mailer;
}

/**
 * Send one mail. Never throws: a failure is logged without the address or the content, and the
 * answer says whether the provider took it.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  const mailer = getMailer();
  if (!mailer) {
    console.warn(`[credo] Mail is not configured: "${mail.kind}" was not sent.`);
    return false;
  }
  try {
    await mailer.send(mail);
    return true;
  } catch (error) {
    const reason = error instanceof MailError ? error.message : "unexpected error";
    console.error(`[credo] Mail "${mail.kind}" failed: ${reason}`);
    return false;
  }
}

/**
 * Run `task` once the response has gone out, so how long an answer takes says nothing about what
 * was sent. The host keeps the function alive for it. Outside a request (tests) it starts at once.
 */
export function afterResponse(task: () => Promise<unknown>): void {
  const run = () =>
    task().catch((error: unknown) => {
      console.error(`[credo] A task after the response failed (${error instanceof Error ? error.name : "unknown"})`);
    });
  try {
    after(run);
  } catch {
    void run();
  }
}

export { MailError, type Mail, type Mailer } from "./mailer";
