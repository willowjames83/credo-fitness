import type { Mail, Mailer } from "./mailer";

/** A test double: keeps what would have been sent. `failWith` makes the next sends throw. */
export function createFakeMailer(): Mailer & { sent: Mail[]; failWith: Error | null } {
  const fake: Mailer & { sent: Mail[]; failWith: Error | null } = {
    sent: [],
    failWith: null,
    async send(mail) {
      if (fake.failWith) throw fake.failWith;
      fake.sent.push(mail);
    },
  };
  return fake;
}
