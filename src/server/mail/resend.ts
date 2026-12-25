import { MailError, type Mailer } from "./mailer";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

export interface ResendOptions {
  apiKey: string;
  /** `hello@credo.example` or `Credo <hello@credo.example>`, on a domain verified in Resend. */
  from: string;
  timeoutMs?: number;
}

/**
 * Sends through Resend's HTTP API. One attempt: the person who asked can ask again. Resend's error
 * `message` can quote the recipient, so only the status and the error's `name` are passed on.
 */
export function createResendMailer({ apiKey, from, timeoutMs = TIMEOUT_MS }: ResendOptions): Mailer {
  return {
    async send(mail) {
      let res: Response;
      try {
        res = await fetch(ENDPOINT, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "User-Agent": "credo" },
          body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new MailError(timedOut ? `no answer from Resend in ${timeoutMs} ms` : "Resend is unreachable");
      }
      if (res.ok) return;
      const body = (await res.json().catch(() => null)) as { name?: unknown } | null;
      const name = typeof body?.name === "string" && /^[a-z_]{1,60}$/.test(body.name) ? ` ${body.name}` : "";
      throw new MailError(`Resend answered ${res.status}${name}`);
    },
  };
}
