import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request } from 'express';
import { hashId } from './logger.ts';

function loadFirebaseProjectId(): string {
  const envId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (envId) return envId;

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  try {
    candidatePaths.unshift(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../firebase-applet-config.json')
    );
  } catch {}

  for (const cfgPath of candidatePaths) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (typeof parsed?.projectId === 'string' && parsed.projectId.trim()) {
          return parsed.projectId.trim();
        }
      }
    } catch {}
  }

  return 'gen-lang-client-0860887544';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certsExpireAt > now && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(FIREBASE_CERTS_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
    const json = (await res.json()) as Record<string, string>;
    cachedCerts = json;
    certsExpireAt = Date.now() + Math.max(60_000, Math.min(maxAgeMs, 6 * 3600_000));
    return cachedCerts;
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64UrlJson(segment: string): any {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

export class InvalidAuthTokenError extends Error {
  constructor(message = 'Token autentikasi tidak valid atau kedaluwarsa.') {
    super(message);
    this.name = 'InvalidAuthTokenError';
  }
}

export interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
}

export interface VerifiedCallerContext {
  authenticated: boolean;
  uid: string | null;
  email?: string;
  emailVerified?: boolean;
  actorKey: string;
  ipHash: string;
}

export async function verifyFirebaseIdTokenString(token: string): Promise<VerifiedUser> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    throw new InvalidAuthTokenError('Format token tidak valid.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: any;
  let payload: any;
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new InvalidAuthTokenError('Token tidak dapat didekode.');
  }

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string' || !header.kid) {
    throw new InvalidAuthTokenError('Algoritma atau key ID token tidak valid.');
  }

  let certs = await getFirebasePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    certsExpireAt = 0;
    certs = await getFirebasePublicCerts();
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new InvalidAuthTokenError('Sertifikat penandatangan token tidak ditemukan.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigNormalized = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = (4 - (sigNormalized.length % 4)) % 4;
  const sigBuf = Buffer.from(sigNormalized + '='.repeat(sigPad), 'base64');

  const isValidSig = verifier.verify(certPem, sigBuf);
  if (!isValidSig) {
    throw new InvalidAuthTokenError('Tanda tangan token tidak valid.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload?.aud !== FIREBASE_PROJECT_ID || payload?.iss !== expectedIssuer) {
    throw new InvalidAuthTokenError('Audience atau issuer token tidak cocok.');
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) {
    throw new InvalidAuthTokenError('Sesi token telah kedaluwarsa.');
  }
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new InvalidAuthTokenError('Waktu penerbitan token tidak valid.');
  }
  if (typeof payload?.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new InvalidAuthTokenError('Identitas user pada token tidak valid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: Boolean(payload.email_verified),
  };
}

export async function verifyUser(authHeader: string | undefined): Promise<VerifiedUser | null> {
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  try {
    return await verifyFirebaseIdTokenString(token);
  } catch {
    return null;
  }
}

export function extractClientIp(req: Request): string {
  // Prefer Express-resolved req.ip (respects `trust proxy: 1` and ignores client-prepended X-Forwarded-For hops)
  if (typeof req.ip === 'string' && req.ip.trim()) {
    return req.ip.trim();
  }
  const edgeRealIp = req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-real-ip'];
  if (typeof edgeRealIp === 'string' && edgeRealIp.trim()) {
    const parts = edgeRealIp.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  if (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress.trim()) {
    return req.socket.remoteAddress.trim();
  }
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    const parts = fwd.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  if (Array.isArray(fwd) && fwd.length > 0) {
    const lastEntry = String(fwd[fwd.length - 1] || '');
    const parts = lastEntry.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return 'unknown';
}

export async function resolveCallerContext(req: Request): Promise<VerifiedCallerContext> {
  const ipHash = hashId(extractClientIp(req));
  const rawAuth = req.headers.authorization;
  const headerStr = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;

  if (!headerStr || !headerStr.trim()) {
    return {
      authenticated: false,
      uid: null,
      actorKey: `g:${ipHash}`,
      ipHash,
    };
  }

  const match = headerStr.trim().match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new InvalidAuthTokenError('Header Authorization harus menggunakan format Bearer <token>.');
  }

  const verified = await verifyFirebaseIdTokenString(match[1]);
  return {
    authenticated: true,
    uid: verified.uid,
    email: verified.email,
    emailVerified: verified.emailVerified,
    actorKey: `u:${hashId(verified.uid)}`,
    ipHash,
  };
}
