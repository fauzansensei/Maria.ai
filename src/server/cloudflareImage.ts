export const CF_DAILY_IMAGE_LIMIT = 5;
export const CF_FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const CF_ACCOUNT_ID_REGEX = /^[a-f0-9]{16,64}$/i;
const BASE64_REGEX = /^[A-Za-z0-9+/=\r\n]+$/;
const DAY_SECONDS = 86400;
const MEMORY_MAX_KEYS = 5000;

export class CloudflareImageError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'cf_image_error') {
    super(message);
    this.name = 'CloudflareImageError';
    this.status = status;
    this.code = code;
  }
}

export interface CloudflareFluxResult {
  image: string;
  model: string;
  used: number;
  remaining: number;
  limit: number;
}

interface MemoryQuotaEntry {
  count: number;
  expiresAt: number;
}

const memoryDailyQuotas = new Map<string, MemoryQuotaEntry>();
let lastPruneAt = Date.now();

function pruneMemoryQuotas(now: number) {
  if (now - lastPruneAt < 60_000 && memoryDailyQuotas.size < MEMORY_MAX_KEYS) return;
  lastPruneAt = now;
  for (const [k, entry] of memoryDailyQuotas.entries()) {
    if (entry.expiresAt <= now || entry.count <= 0) {
      memoryDailyQuotas.delete(k);
    }
  }
  if (memoryDailyQuotas.size > MEMORY_MAX_KEYS) {
    const excess = memoryDailyQuotas.size - MEMORY_MAX_KEYS;
    let removed = 0;
    for (const k of memoryDailyQuotas.keys()) {
      memoryDailyQuotas.delete(k);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

function getQuotaKey(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const datePart = new Date().toISOString().slice(0, 10);
  return `img:${safeUid}:${datePart}`;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { url: url.replace(/\/$/, ''), token };
  } catch {
    return null;
  }
}

async function execRedis(
  cfg: { url: string; token: string },
  ...cmd: (string | number)[]
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cmd),
      signal: controller.signal,
    });
    if (!r.ok) {
      throw new Error(`Redis HTTP ${r.status}`);
    }
    const json = (await r.json()) as { result?: unknown };
    return json.result;
  } finally {
    clearTimeout(timeout);
  }
}

async function incrementDailyQuota(key: string): Promise<{ used: number; backend: 'redis' | 'memory' }> {
  const redisCfg = getRedisConfig();
  if (redisCfg) {
    try {
      const used = Number(await execRedis(redisCfg, 'INCR', key));
      if (!Number.isFinite(used) || used < 1) {
        throw new Error('Invalid Redis INCR result');
      }
      if (used === 1) {
        await execRedis(redisCfg, 'EXPIRE', key, DAY_SECONDS);
      }
      return { used, backend: 'redis' };
    } catch {
      throw new CloudflareImageError('Layanan kuota sedang bermasalah, coba lagi nanti.', 503, 'quota_unavailable');
    }
  }

  const now = Date.now();
  pruneMemoryQuotas(now);
  const existing = memoryDailyQuotas.get(key);
  if (!existing || existing.expiresAt <= now) {
    const entry = { count: 1, expiresAt: now + DAY_SECONDS * 1000 };
    memoryDailyQuotas.set(key, entry);
    return { used: 1, backend: 'memory' };
  }
  existing.count += 1;
  memoryDailyQuotas.set(key, existing);
  return { used: existing.count, backend: 'memory' };
}

async function decrementDailyQuota(key: string, backend: 'redis' | 'memory'): Promise<void> {
  if (backend === 'redis') {
    const redisCfg = getRedisConfig();
    if (!redisCfg) return;
    try {
      await execRedis(redisCfg, 'DECR', key);
    } catch {
      // Best-effort rollback only
    }
    return;
  }

  const existing = memoryDailyQuotas.get(key);
  if (existing && existing.count > 0) {
    existing.count -= 1;
    if (existing.count <= 0) {
      memoryDailyQuotas.delete(key);
    } else {
      memoryDailyQuotas.set(key, existing);
    }
  }
}

export function hasCloudflareCredentials(): boolean {
  const accountId = (process.env.CF_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CF_API_TOKEN || '').trim();
  return Boolean(accountId && apiToken && CF_ACCOUNT_ID_REGEX.test(accountId));
}

function getCloudflareCredentials(): { accountId: string; apiToken: string } {
  const accountId = (process.env.CF_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CF_API_TOKEN || '').trim();
  if (!accountId || !apiToken) {
    throw new CloudflareImageError(
      'Engine Cloudflare Flux belum dikonfigurasi di server (CF_ACCOUNT_ID / CF_API_TOKEN).',
      503,
      'cf_not_configured'
    );
  }
  if (!CF_ACCOUNT_ID_REGEX.test(accountId)) {
    throw new CloudflareImageError(
      'Konfigurasi CF_ACCOUNT_ID di server tidak valid.',
      503,
      'cf_invalid_account_id'
    );
  }
  return { accountId, apiToken };
}

export async function generateCloudflareFluxImage(params: {
  uid: string;
  prompt: string;
  steps?: number;
}): Promise<CloudflareFluxResult> {
  const uid = String(params.uid || '').trim();
  if (!uid) {
    throw new CloudflareImageError('Login dulu untuk membuat gambar', 401, 'auth_required');
  }

  const prompt = String(params.prompt || '').trim().slice(0, 2000);
  if (!prompt) {
    throw new CloudflareImageError('Prompt kosong', 400, 'empty_prompt');
  }

  const { accountId, apiToken } = getCloudflareCredentials();
  const safeSteps = Number.isInteger(params.steps)
    ? Math.min(8, Math.max(1, Number(params.steps)))
    : 4;

  const key = getQuotaKey(uid);
  const { used, backend } = await incrementDailyQuota(key);

  if (used > CF_DAILY_IMAGE_LIMIT) {
    throw new CloudflareImageError('Kuota gambar hari ini habis', 429, 'daily_quota_exceeded');
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${CF_FLUX_MODEL}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt, steps: safeSteps }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as {
      result?: { image?: unknown };
      errors?: unknown;
    } | null;

    const rawImage = typeof data?.result?.image === 'string' ? data.result.image.replace(/\s+/g, '') : '';
    if (!response.ok || !rawImage || rawImage.length < 100 || !BASE64_REGEX.test(rawImage)) {
      await decrementDailyQuota(key, backend);
      throw new CloudflareImageError(
        'Gambar gagal dibuat, coba lagi nanti',
        502,
        `cf_upstream_${response.status}`
      );
    }

    return {
      image: `data:image/jpeg;base64,${rawImage}`,
      model: CF_FLUX_MODEL,
      used,
      remaining: Math.max(0, CF_DAILY_IMAGE_LIMIT - used),
      limit: CF_DAILY_IMAGE_LIMIT,
    };
  } catch (err) {
    if (err instanceof CloudflareImageError) {
      throw err;
    }
    await decrementDailyQuota(key, backend);
    throw new CloudflareImageError('Gambar gagal dibuat, coba lagi nanti', 502, 'cf_fetch_failed');
  } finally {
    clearTimeout(timeout);
  }
}
