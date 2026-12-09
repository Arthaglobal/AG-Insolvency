import { Global, Module } from '@nestjs/common';
import { MAILER, mailerFromEnv } from './mailer';

/** Email as in AGCSCM: SES when configured, otherwise .eml files in apps/api/.mail-outbox on a developer's PC. */
@Global()
@Module({ providers: [{ provide: MAILER, useFactory: mailerFromEnv }], exports: [MAILER] })
export class MailModule {}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Plain text and HTML of an email from paragraphs; links are shown in full, so nothing is hidden behind a label. */
export function letter(paragraphs: string[], footer = 'Sent from AG Insolvency on behalf of the insolvency professional. Please do not reply to this address.') {
  const text = [...paragraphs, '', footer].join('\n\n');
  const html = `<div style="font-family:Georgia,serif;font-size:15px;line-height:1.5;color:#1d2433;max-width:640px">${paragraphs.map((p) => `<p>${esc(p).replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</p>`).join('')}<hr style="border:0;border-top:1px solid #ddd"><p style="font-size:12px;color:#666">${esc(footer)}</p></div>`;
  return { text, html };
}
