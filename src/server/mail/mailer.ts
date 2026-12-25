/** What a mail provider implements, and what callers hand it. */

export interface Mail {
  /** A short name for the logs, e.g. `password-reset`. */
  kind: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  /** Resolves once the provider has accepted the mail. Throws `MailError` otherwise. */
  send(mail: Mail): Promise<void>;
}

/** A failed send. The message goes to the logs, so it never holds an address, link or token. */
export class MailError extends Error {
  override name = "MailError";
}
