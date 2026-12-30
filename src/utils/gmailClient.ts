import { blobToBase64 } from './exports';

export interface MimeAttachment {
  filename: string;
  contentType: string;
  blob: Blob;
}

export interface MimeMessageInput {
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  body: string;
  attachment?: MimeAttachment;
}

function sanitizeHeaderValue(val: string): string {
  return val.replace(/[\r\n]+/g, ' ').trim();
}

function sanitizeFilename(val: string): string {
  const cleaned = val.replace(/[\\/:*?"<>|\r\n]+/g, '_').trim();
  return cleaned.slice(0, 100) || 'report.pdf';
}

function wrapBase64Lines(b64: string): string {
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function toBase64Url(text: string): string {
  return utf8ToBase64(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeRfc2047Subject(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${utf8ToBase64(clean)}?=`;
}

export function isValidEmail(addr: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(addr.trim());
}

export async function buildRfc2822Message(input: MimeMessageInput): Promise<string> {
  const from = sanitizeHeaderValue(input.from);
  const to = input.to.map(sanitizeHeaderValue).join(', ');
  const cc = (input.cc || []).map(sanitizeHeaderValue).filter(Boolean).join(', ');
  const subject = encodeRfc2047Subject(input.subject);

  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    ...(cc ? [`Cc: ${cc}`] : []),
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
  ];

  if (!input.attachment) {
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push('Content-Transfer-Encoding: base64');
    return `${headers.join('\r\n')}\r\n\r\n${wrapBase64Lines(utf8ToBase64(input.body))}\r\n`;
  }

  const boundary = `antila_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const attName = sanitizeFilename(input.attachment.filename);
  const attType = sanitizeHeaderValue(input.attachment.contentType || 'application/octet-stream');
  const attB64 = await blobToBase64(input.attachment.blob);

  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64Lines(utf8ToBase64(input.body)),
    '',
    `--${boundary}`,
    `Content-Type: ${attType}; name="${attName}"`,
    `Content-Disposition: attachment; filename="${attName}"`,
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64Lines(attB64),
    '',
    `--${boundary}--`,
    '',
  ];

  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
}

export async function sendViaGmail(
  accessToken: string,
  input: MimeMessageInput,
): Promise<{ messageId: string }> {
  const mime = await buildRfc2822Message(input);
  const raw = toBase64Url(mime);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401) {
    const err: any = new Error('Your Google sign-in has expired. Please sign in again and retry.');
    err.status = 401;
    throw err;
  }

  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = data?.error?.message || '';
    } catch {
      // ignore parse error
    }
    throw new Error(detail || 'Could not send this email right now. Please try again or download the draft.');
  }

  const data = await res.json();
  return { messageId: String(data?.id || '') };
}

export async function buildEmlDraftBlob(input: Omit<MimeMessageInput, 'from'> & { from?: string }): Promise<Blob> {
  const mime = await buildRfc2822Message({
    from: input.from || 'your-email@company.com',
    to: input.to.length ? input.to : ['recipient@company.com'],
    cc: input.cc,
    subject: input.subject,
    body: input.body,
    attachment: input.attachment,
  });
  return new Blob([`X-Unsent: 1\r\n${mime}`], { type: 'message/rfc822;charset=utf-8' });
}
