import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';

/** A file sent with an email. */
export interface MailAttachment { name: string; contentType: string; base64: string }
/** One email; fromName sends it under another name (the RP's office), replyTo sends replies elsewhere; fromAddress another sender on the platform's domain. */
export interface OutMail { to: string[]; subject: string; text: string; html: string; fromName?: string | null; replyTo?: string[]; fromAddress?: string | null; attachments?: MailAttachment[] }
/** Sends one email. Returns the provider's message id. */
export interface Mailer {
  readonly name: string;
  send(mail: OutMail): Promise<string>;
}
/** The address part of "Name <address>". */
export const addressOf = (from: string) => /<([^>]+)>/.exec(from)?.[1] ?? from.trim();
/** "Name" <address>, the name encoded when it is not plain ASCII. */
export function fromHeader(from: string, name?: string | null) {
  if (!name) return from;
  const clean = name.replace(/["\r\n<>]/g, '').slice(0, 120);
  const shown = /^[\x20-\x7e]*$/.test(clean) ? `"${clean}"` : `=?UTF-8?B?${Buffer.from(clean).toString('base64')}?=`;
  return `${shown} <${addressOf(from)}>`;
}
export const MAILER = 'MAILER';

const CRLF = '\r\n';
const b64Lines = (b64: string) => (b64.match(/.{1,76}/g) ?? ['']).join(CRLF);
const encName = (n: string) => (/^[\x20-\x7e]*$/.test(n) ? n.replace(/"/g, '') : `=?UTF-8?B?${Buffer.from(n).toString('base64')}?=`);

/** The whole message as MIME (text and HTML, with any attachments), for .eml files and raw SES sends. */
export function mimeMessage(from: string, mail: OutMail, id: string) {
  const alt = `a-${id}`; const mixed = `m-${id}`;
  const head = [
    `From: ${fromHeader(mail.fromAddress ?? from, mail.fromName)}`, ...(mail.replyTo?.length ? [`Reply-To: ${mail.replyTo.join(', ')}`] : []), `To: ${mail.to.join(', ')}`, `Subject: =?UTF-8?B?${Buffer.from(mail.subject).toString('base64')}?=`, `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${id}@local.aginsolvency>`, 'MIME-Version: 1.0',
  ];
  const body = [
    `--${alt}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64Lines(Buffer.from(mail.text).toString('base64')),
    `--${alt}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64Lines(Buffer.from(mail.html).toString('base64')),
    `--${alt}--`,
  ];
  if (!mail.attachments?.length) return [...head, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...body, ''].join(CRLF);
  return [
    ...head, `Content-Type: multipart/mixed; boundary="${mixed}"`, '',
    `--${mixed}`, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...body,
    ...mail.attachments.flatMap((a) => [`--${mixed}`, `Content-Type: ${a.contentType}; name="${encName(a.name)}"`, `Content-Disposition: attachment; filename="${encName(a.name)}"`, 'Content-Transfer-Encoding: base64', '', b64Lines(a.base64)]),
    `--${mixed}--`, '',
  ].join(CRLF);
}

/** Amazon SES in AWS. The sending domain is verified in SES (DKIM records added at GoDaddy). */
export class SesMailer implements Mailer {
  readonly name = 'ses';
  private readonly client: SESv2Client;
  constructor(private readonly from: string, region?: string) {
    this.client = new SESv2Client({ region });
  }
  async send(mail: OutMail) {
    if (mail.attachments?.length) {
      // With files: the whole MIME message is sent as it is.
      const res = await this.client.send(new SendEmailCommand({ Destination: { ToAddresses: mail.to }, Content: { Raw: { Data: Buffer.from(mimeMessage(this.from, mail, randomUUID())) } } }));
      return res.MessageId ?? 'ses';
    }
    const res = await this.client.send(new SendEmailCommand({
      FromEmailAddress: fromHeader(mail.fromAddress ?? this.from, mail.fromName),
      Destination: { ToAddresses: mail.to },
      ...(mail.replyTo?.length ? { ReplyToAddresses: mail.replyTo } : {}),
      Content: { Simple: { Subject: { Data: mail.subject, Charset: 'UTF-8' }, Body: { Text: { Data: mail.text, Charset: 'UTF-8' }, Html: { Data: mail.html, Charset: 'UTF-8' } } } },
    }));
    return res.MessageId ?? 'ses';
  }
}

/**
 * LOCAL DEVELOPMENT AND TESTS: writes each email as a .eml file (open it in Outlook or any mail
 * program) instead of sending it, so nothing reaches anyone while testing.
 */
export class FileMailer implements Mailer {
  readonly name = 'file';
  constructor(private readonly dir: string, private readonly from: string) {}
  async send(mail: OutMail) {
    await fs.mkdir(this.dir, { recursive: true });
    const eml = mimeMessage(this.from, mail, randomUUID());
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${mail.subject.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 60)}.eml`;
    await fs.writeFile(join(this.dir, name), eml);
    return `file:${name}`;
  }
}

export const mailFrom = () => process.env.MAIL_FROM ?? 'AG Insolvency <no-reply@aginsolvency.test>';

/** SES when MAIL_DRIVER=ses (AWS); otherwise .eml files in LOCAL_MAIL_DIR (default apps/api/.mail-outbox). */
export function mailerFromEnv(): Mailer {
  if (process.env.MAIL_DRIVER === 'ses') return new SesMailer(mailFrom(), process.env.AWS_REGION);
  return new FileMailer(process.env.LOCAL_MAIL_DIR ?? join(process.cwd(), '.mail-outbox'), mailFrom());
}
