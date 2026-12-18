import type { VerifiedCallerContext } from './auth.ts';

export type UserTier = 'free' | 'standard' | 'pro';
export type RateLimitTier = 'chat' | 'media' | 'upload_chunk' | 'tools' | 'read';
export type LimitKey = UserTier | 'ip';

export const LIMITS: Record<LimitKey, number> = {
  free: 30,
  standard: 60,
  pro: 120,
  ip: 90,
};

interface TierPolicy {
  windowSec: number;
  authLimit: number;
  guestLimit: number;
}

const TIER_POLICIES: Record<RateLimitTier, TierPolicy> = {
  chat: { windowSec: 60, authLimit: 45, guestLimit: 20 },
  media: { windowSec: 60, authLimit: 20, guestLimit: 8 },
  upload_chunk: { windowSec: 60, authLimit: 180, guestLimit: 90 },
  tools: { windowSec: 60, authLimit: 30, guestLimit: 12 },
  read: { windowSec: 60, authLimit: 90, guestLimit: 45 },
};

export interface RateResult {
  ok: boolean;
  retryAfter: number;
}

const memoryBuckets = new Map<string, number[]>();
let lastPruneAt = Date.now();

function checkInMemorySlidingWindow(
  key: string,
  max: number,
  windowSec = 60
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const cutoff = now - windowMs;

  if (now - lastPruneAt > 60_000 || memoryBuckets.size > 5000) {
    lastPruneAt = now;
    for (const [k, stamps] of memoryBuckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) memoryBuckets.delete(k);
      else memoryBuckets.set(k, fresh);
    }
  }

  const existing = (memoryBuckets.get(key) || []).filter((t) => t > cutoff);
  if (existing.length >= max) {
    const oldest = existing[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    memoryBuckets.set(key, existing);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  existing.push(now);
  memoryBuckets.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, max - existing.length),
    retryAfterSec: 0,
  };
}

async function checkUpstashSlidingWindow(
  key: string,
  limit: number,
  windowSec: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number } | null> {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;

  try {
    const windowBucket = Math.floor(Date.now() / (windowSec * 1000));
    const redisKey = `maria:rl:${key}:${windowBucket}`;
    const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, windowSec + 2, 'NX'],
      ]),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const count = Number(data?.[0]?.result || 1);
    if (count > limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: windowSec,
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, limit - count),
      retryAfterSec: 0,
    };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  key: string,
  kind: LimitKey = 'free',
  multiplier = 1
): Promise<RateResult> {
  const safeMult = Number.isFinite(multiplier) ? Math.min(1, Math.max(0.2, multiplier)) : 1;
  const max = Math.max(2, Math.floor(LIMITS[kind] * safeMult));
  const bucketKey = `${kind}:${key}`;
  const upstash = await checkUpstashSlidingWindow(bucketKey, max, 60);
  if (upstash) {
    return { ok: upstash.allowed, retryAfter: upstash.retryAfterSec };
  }
  const local = checkInMemorySlidingWindow(bucketKey, max, 60);
  return { ok: local.allowed, retryAfter: local.retryAfterSec };
}

export async function checkTierRateLimit(
  caller: VerifiedCallerContext,
  tier: RateLimitTier,
  multiplier = 1
): Promise<{ allowed: boolean; limit: number; remaining: number; retryAfterSec: number }> {
  const policy = TIER_POLICIES[tier];
  const safeMult = Number.isFinite(multiplier) ? Math.min(1, Math.max(0.2, multiplier)) : 1;
  const baseLimit = caller.authenticated ? policy.authLimit : policy.guestLimit;
  const limit = Math.max(2, Math.floor(baseLimit * safeMult));
  const bucketKey = `${tier}:${caller.actorKey}`;

  const upstash = await checkUpstashSlidingWindow(bucketKey, limit, policy.windowSec);
  if (upstash) {
    return { ...upstash, limit };
  }
  const local = checkInMemorySlidingWindow(bucketKey, limit, policy.windowSec);
  return { ...local, limit };
}
