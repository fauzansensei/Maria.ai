import { authFetch } from './security.ts';

export interface GeneratedFluxImageResult {
  image: string;
  model?: string;
  used?: number;
  remaining?: number;
  limit?: number;
}

const SAFE_RASTER_DATA_URL_REGEX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeGeneratedImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && SAFE_RASTER_DATA_URL_REGEX.test(value.trim());
}

export async function generateImageWithQuota(prompt: string): Promise<GeneratedFluxImageResult> {
  const cleanPrompt = String(prompt ?? '').trim().slice(0, 2000);
  if (!cleanPrompt) {
    throw new Error('Prompt kosong');
  }

  const r = await authFetch('/api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: cleanPrompt }),
  });

  const data = (await r.json().catch(() => ({}))) as {
    image?: string;
    model?: string;
    used?: number;
    remaining?: number;
    limit?: number;
    error?: string;
  };

  if (!r.ok || !isSafeGeneratedImageDataUrl(data.image)) {
    throw new Error(data.error ?? 'Gambar gagal dibuat');
  }

  return {
    image: data.image,
    model: data.model,
    used: typeof data.used === 'number' ? data.used : undefined,
    remaining: typeof data.remaining === 'number' ? data.remaining : undefined,
    limit: typeof data.limit === 'number' ? data.limit : undefined,
  };
}

export async function generateImage(prompt: string): Promise<string> {
  const result = await generateImageWithQuota(prompt);
  return result.image;
}
