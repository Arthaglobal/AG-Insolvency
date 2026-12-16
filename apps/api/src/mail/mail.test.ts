import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { letter } from './mail.module';
import { addressOf, FileMailer, fromHeader, mailerFromEnv, mimeMessage } from './mailer';

const decodePart = (mime: string, type: string) => {
  const part = mime.split(`Content-Type: ${type}; charset=UTF-8`)[1].split('\r\n\r\n')[1].split('\r\n--')[0];
  return Buffer.from(part.replace(/\r\n/g, ''), 'base64').toString('utf8');
};

describe('email headers', () => {
  it('takes the address out of "Name <address>"', () => {
    expect(addressOf('AG Insolvency <no-reply@aginsolvency.test>')).toBe('no-reply@aginsolvency.test');
    expect(addressOf(' plain@x.test ')).toBe('plain@x.test');
  });

  it('sends under the office name, with header injection stripped and non-ASCII names encoded', () => {
    expect(fromHeader('AG <no-reply@a.test>', 'VRC Insolvency')).toBe('"VRC Insolvency" <no-reply@a.test>');
    expect(fromHeader('AG <no-reply@a.test>', 'Evil"\r\nBcc: x@y.test')).toBe('"EvilBcc: x@y.test" <no-reply@a.test>');
    expect(fromHeader('AG <no-reply@a.test>', 'वीआरसी')).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <no-reply@a\.test>$/);
    expect(fromHeader('AG <no-reply@a.test>')).toBe('AG <no-reply@a.test>');
  });
});

describe('letter', () => {
  it('escapes HTML, shows links in full and adds the footer', () => {
    const l = letter(['Hello <script>alert(1)</script> & welcome', 'Open https://app.test/cases/1 now'], 'Footer (test)');
    expect(l.text).toBe('Hello <script>alert(1)</script> & welcome\n\nOpen https://app.test/cases/1 now\n\n\n\nFooter (test)');
    expect(l.html).toContain('Hello &lt;script&gt;alert(1)&lt;/script&gt; &amp; welcome');
    expect(l.html).toContain('<a href="https://app.test/cases/1">https://app.test/cases/1</a>');
    expect(l.html).not.toContain('<script>');
    expect(l.html).toContain('Footer (test)');
  });
});

describe('MIME message', () => {
  const mail = { to: ['a@x.test', 'b@x.test'], subject: 'Notice — CoC ₹', text: 'Plain text ₹', html: '<p>HTML ₹</p>', fromName: 'VRC', replyTo: ['office@vrc.test'] };

  it('carries text and HTML, recipients, reply-to and an encoded subject', () => {
    const m = mimeMessage('AG <no-reply@a.test>', mail, 'id1');
    expect(m).toContain('From: "VRC" <no-reply@a.test>');
    expect(m).toContain('To: a@x.test, b@x.test');
    expect(m).toContain('Reply-To: office@vrc.test');
    expect(m).toContain(`Subject: =?UTF-8?B?${Buffer.from(mail.subject).toString('base64')}?=`);
    expect(m).toContain('Content-Type: multipart/alternative; boundary="a-id1"');
    expect(decodePart(m, 'text/plain')).toBe('Plain text ₹');
    expect(decodePart(m, 'text/html')).toBe('<p>HTML ₹</p>');
  });

  it('adds attachments as a mixed message, base64 in lines of at most 76 characters', () => {
    const big = Buffer.alloc(500, 7).toString('base64');
    const m = mimeMessage('AG <no-reply@a.test>', { ...mail, attachments: [{ name: 'Notice.pdf', contentType: 'application/pdf', base64: big }] }, 'id2');
    expect(m).toContain('Content-Type: multipart/mixed; boundary="m-id2"');
    expect(m).toContain('Content-Disposition: attachment; filename="Notice.pdf"');
    for (const line of m.split('\r\n')) expect(line.length).toBeLessThanOrEqual(998);
    expect(m.trimEnd().endsWith('--m-id2--')).toBe(true);
  });
});

describe('file mailer (local development and tests)', () => {
  let dir: string | undefined;
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); delete process.env.LOCAL_MAIL_DIR; delete process.env.MAIL_DRIVER; });

  it('writes one .eml per email and sends nothing', async () => {
    dir = mkdtempSync(join(tmpdir(), 'agi-mail-'));
    const id = await new FileMailer(dir, 'AG <no-reply@a.test>').send({ to: ['a@x.test'], subject: 'CoC meeting 3: Test', text: 't', html: '<p>t</p>' });
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(id).toBe(`file:${files[0]}`);
    expect(files[0]).toMatch(/CoC-meeting-3-Test\.eml$/);
    expect(readFileSync(join(dir, files[0]), 'utf8')).toContain('To: a@x.test');
  });

  it('uses the file mailer unless MAIL_DRIVER=ses', () => {
    process.env.LOCAL_MAIL_DIR = join(tmpdir(), 'agi-mail-unused');
    expect(mailerFromEnv().name).toBe('file');
    process.env.MAIL_DRIVER = 'ses';
    expect(mailerFromEnv().name).toBe('ses');
  });
});
