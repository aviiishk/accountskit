import { createTransport } from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
export interface Mailer {
  /** Throws when the mail server does not take the message. */
  send(mail: Mail): Promise<void>;
}

/** Any provider works through SMTP, for example smtps://user:key@smtp.example.com:465. */
export function smtpMailer(url: string, from: string, replyTo?: string): Mailer {
  // Without encryption the password and the invitation link would travel in the clear. Only this computer is exempt.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  const transport = createTransport(
    {
      url,
      requireTLS: !local,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    },
    { from, ...(replyTo ? { replyTo } : {}) },
  );
  return {
    async send(mail) {
      await transport.sendMail(mail);
    },
  };
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Names come from the person who invites. Links are not made from them, and dots are followed by an invisible mark in the
 * text so that mail programs do not turn a workspace called "free-gift.example" into a link.
 */
export function invitationMail(p: {
  to: string;
  workspace: string;
  inviter: string;
  role: string;
  url: string;
}): Mail {
  const plain = (s: string) => s.replace(/\s+/g, ' ').replace(/\./g, '.\u2060');
  const [workspace, inviter] = [plain(p.workspace), plain(p.inviter)];
  const lines = [
    `${inviter} invited you to the workspace "${workspace}" on AccountsKit as ${p.role}.`,
    `The link works once, for ${p.to}, for 7 days. If you did not expect this, ignore this email.`,
  ];
  return {
    to: p.to,
    subject: `Join ${workspace} on AccountsKit`,
    text: `${lines[0]}\n\nAccept the invitation:\n${p.url}\n\n${lines[1]}\n`,
    html: `<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:520px;margin:0 auto;padding:24px"><p>${escape(lines[0]!)}</p><p style="margin:28px 0"><a href="${escape(p.url)}" style="background:#2563eb;color:#ffffff;padding:14px 24px;border-radius:999px;text-decoration:none;font-weight:bold">Accept the invitation</a></p><p style="font-size:14px;color:#6b7280">${escape(lines[1]!)}</p></body></html>`,
  };
}
