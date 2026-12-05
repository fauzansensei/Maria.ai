import dns from 'dns/promises';
import net from 'net';
import type { Request, Response, NextFunction } from 'express';

export * from './redact.ts';
export * from './logger.ts';
export * from './injection.ts';
export * from './output.ts';
export * from './ratelimit.ts';
export * from './auth.ts';

import {
  extractClientIp,
  InvalidAuthTokenError,
  resolveCallerContext,
  type VerifiedCallerContext,
} from './auth.ts';
import { scanInput, shouldBlockOnInjection } from './injection.ts';
import { safeLog, securityLog } from './logger.ts';
import { checkRateLimit, checkTierRateLimit, type RateLimitTier } from './ratelimit.ts';
import { redactError } from './redact.ts';

export type AuthenticatedRequest = Request & { caller?: VerifiedCallerContext };

/**
 * Dual-layer Express security middleware:
 * 1) Strict response caching/sniffing headers
 * 2) Pre-auth IP flood rate limit
 * 3) Cryptographic Firebase ID token verification (UID strictly from token)
 * 4) Per-caller tiered rate limit
 */
export function createSecurityMiddleware(tier: RateLimitTier, options?: { requireAuth?: boolean }) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const rawIp = extractClientIp(req);
    try {
      // Layer 1: IP flood protection prior to auth/payload work
      const ipFlood = await checkRateLimit(rawIp, 'ip');
      if (!ipFlood.ok) {
        res.setHeader('Retry-After', String(ipFlood.retryAfter));
        securityLog('rate_limited', { ip: rawIp, detail: `ip:${req.path}` });
        res.status(429).json({
          error: `Terlalu banyak permintaan dalam waktu singkat. Coba lagi dalam ${ipFlood.retryAfter} detik.`,
        });
        return;
      }

      // Layer 2: Verify Firebase token if supplied
      const caller = await resolveCallerContext(req);
      req.caller = caller;

      if (options?.requireAuth && !caller.authenticated) {
        securityLog('auth_failed', { ip: rawIp, detail: `auth_required:${req.path}` });
        res.status(401).json({ error: 'Silakan masuk dengan akun Google terlebih dahulu.' });
        return;
      }

      // Layer 3: Per-caller tiered rate limit
      const rl = await checkTierRateLimit(caller, tier);
      res.setHeader('X-RateLimit-Limit', String(rl.limit));
      res.setHeader('X-RateLimit-Remaining', String(rl.remaining));

      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        securityLog('rate_limited', {
          uid: caller.uid || undefined,
          ip: rawIp,
          detail: `${tier}:${req.path}`,
        });
        res.status(429).json({
          error: `Terlalu banyak permintaan dalam waktu singkat. Coba lagi dalam ${rl.retryAfterSec} detik.`,
        });
        return;
      }

      next();
    } catch (err) {
      if (err instanceof InvalidAuthTokenError) {
        securityLog('auth_failed', { ip: rawIp, detail: req.path });
        res.status(401).json({ error: err.message });
        return;
      }
      safeLog(
        'security_middleware_error',
        rawIp,
        { path: req.path, err: redactError(err) },
        'error'
      );
      res.status(500).json({ error: 'Gagal memverifikasi keamanan permintaan.' });
    }
  };
}

/**
 * Evaluates chat input against NFKC + zero-width normalized injection rules.
 * Logs telemetry and enforces BLOCK_ON_INJECTION=true when enabled.
 */
export function evaluatePromptInjectionGuard(
  req: AuthenticatedRequest,
  text: string
): { blocked: boolean; flagged: boolean; matches: string[] } {
  const scan = scanInput(text);
  if (!scan.flagged) {
    return { blocked: false, flagged: false, matches: [] };
  }
  const block = shouldBlockOnInjection();
  securityLog(block ? 'injection_blocked' : 'injection_flagged', {
    uid: req.caller?.uid || undefined,
    ip: extractClientIp(req),
    detail: scan.matches.join(','),
  });
  return { blocked: block, flagged: true, matches: scan.matches };
}

// ============================================================================
// STRICT SSRF / REMOTE URL VALIDATION (IPv4, IPv6, MAPPED & DNS LOOKUP)
// ============================================================================
function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return 0;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  if (ip.startsWith('::ffff:')) {
    const mappedV4 = ip.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrReservedIp(mappedV4);
    }
  }

  if (net.isIPv4(ip)) {
    const num = ipv4ToInt(ip);
    const inRange = (cidrBase: string, maskBits: number) => {
      const baseInt = ipv4ToInt(cidrBase);
      const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
      return (num & mask) === (baseInt & mask);
    };
    return (
      inRange('0.0.0.0', 8) ||
      inRange('10.0.0.0', 8) ||
      inRange('100.64.0.0', 10) ||
      inRange('127.0.0.0', 8) ||
      inRange('169.254.0.0', 16) ||
      inRange('172.16.0.0', 12) ||
      inRange('192.0.0.0', 24) ||
      inRange('192.0.2.0', 24) ||
      inRange('192.168.0.0', 16) ||
      inRange('198.18.0.0', 15) ||
      inRange('198.51.100.0', 24) ||
      inRange('203.0.113.0', 24) ||
      inRange('224.0.0.0', 4) ||
      inRange('240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    return (
      ip === '::' ||
      ip === '::1' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb') ||
      ip.startsWith('ff')
    );
  }

  return true;
}

export function validateSafeRemoteUrlSync(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL tidak valid.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Hanya protokol http:// atau https:// yang diizinkan.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Kredensial tertanam di URL tidak diizinkan.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    throw new Error('Alamat host privat atau lokal tidak diizinkan demi keamanan.');
  }

  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
    throw new Error('Format alamat IP tidak standar tidak diizinkan.');
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error('Alamat IP privat atau lokal tidak diizinkan demi keamanan.');
  }

  return parsed;
}

export async function assertSafePublicRemoteUrl(rawUrl: string): Promise<URL> {
  const parsed = validateSafeRemoteUrlSync(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Alamat IP privat atau lokal tidak diizinkan demi keamanan.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('Host tidak dapat diresolusi.');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Host mengarah ke alamat IP privat atau internal yang diblokir.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('diblokir') || err?.message?.includes('tidak diizinkan')) {
      throw err;
    }
    throw new Error('Domain tujuan tidak dapat diverifikasi melalui DNS publik.');
  }

  return parsed;
}
