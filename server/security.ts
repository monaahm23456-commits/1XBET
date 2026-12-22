import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'jobet_sid';
const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = isHttpsRequest(req);
  const maxAge = 60 * 60 * 24 * 7; // 7 days
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function extractSessionToken(req: Request): string | null {
  const auth = req.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer.length >= 20) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies[SESSION_COOKIE_NAME];
  return sid && sid.length >= 20 ? sid : null;
}

export function verifyCsrfHeader(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.get('authorization')?.toLowerCase().startsWith('bearer ')) return true;
  if (req.get('x-requested-with') === 'XMLHttpRequest') return true;
  const origin = req.get('origin');
  if (!origin) return true; // non-browser curl/internal request without cookie attack surface
  try {
    const originHost = new URL(origin).host;
    const expectedHost = req.get('x-forwarded-host') || req.get('host') || '';
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

export const UPLOAD_DIR = path.resolve(process.cwd(), 'data', 'uploads');

const ALLOWED_IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

function hasValidMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'webp') {
    return (
      buf.slice(0, 4).toString('ascii') === 'RIFF' &&
      buf.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

/**
 * Validates and persists a base64 data-URL image strictly inside `data/uploads/`.
 * Returns the generated safe filename.
 */
export function saveSafeImageDataUrl(dataUrl: string, prefix = 'img'): { filename: string; ext: string } | { error: string } {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return { error: 'يرجى اختيار صورة صالحة بصيغة PNG أو JPG أو WEBP.' };
  }
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    return { error: 'صيغة الصورة غير مدعومة. المسموح فقط: PNG, JPG, WEBP.' };
  }
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_EXT[mime];
  if (!ext) {
    return { error: 'نوع الصورة غير مسموح.' };
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length < 64) {
    return { error: 'ملف الصورة غير صالح.' };
  }
  if (buf.length > 5 * 1024 * 1024) {
    return { error: 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.' };
  }
  if (!hasValidMagicBytes(buf, ext)) {
    return { error: 'محتوى ملف الصورة غير مطابق لصيغته.' };
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'img';
  const filename = `${safePrefix}-${crypto.randomUUID()}.${ext}`;
  const target = path.resolve(UPLOAD_DIR, filename);
  if (!target.startsWith(UPLOAD_DIR + path.sep)) {
    return { error: 'مسار غير صالح.' };
  }
  fs.writeFileSync(target, buf);
  return { filename, ext };
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  if (!/^[a-z0-9_-]+\.(png|jpg|webp)$/i.test(filename)) return null;
  const target = path.resolve(UPLOAD_DIR, filename);
  if (!target.startsWith(UPLOAD_DIR + path.sep)) return null;
  return fs.existsSync(target) ? target : null;
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/') || url.startsWith('/api/public/media/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
