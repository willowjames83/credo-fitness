import type { Mail } from "./mailer";

/** The mails Credo sends: short, plain, no images, no tracking. */

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function passwordResetMail({ to, url, minutes }: { to: string; url: string; minutes: number }): Mail {
  const lead = "Use this link to set a new password for your Credo account.";
  const terms = `It works once and expires in ${minutes} minutes.`;
  const ignore = "If you didn't ask for this, ignore this email. Your password stays the same.";
  return {
    kind: "password-reset",
    to,
    subject: "Reset your Credo password",
    text: `${lead}\n\n${url}\n\n${terms}\n\n${ignore}\n`,
    html:
      `<p>${lead}</p>` +
      `<p><a href="${escapeHtml(url)}">Set a new password</a></p>` +
      `<p>${terms}</p>` +
      `<p>${escapeHtml(ignore)}</p>`,
  };
}
