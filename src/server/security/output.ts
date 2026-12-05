import { z } from 'zod';
import { getCanary, leakedCanary } from './injection.ts';
import { redact } from './redact.ts';

const DEFAULT_CURATED_IMAGE_HOSTS = [
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'lh3.googleusercontent.com',
  'images.unsplash.com',
  'raw.githubusercontent.com',
  'user-images.githubusercontent.com',
  'avatars.githubusercontent.com',
];

export function allowedHosts(): string[] {
  const configured = (process.env.ALLOWED_IMAGE_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_CURATED_IMAGE_HOSTS, ...configured]));
}

/**
 * Checks whether an external HTTPS image URL points to a host explicitly permitted by ALLOWED_IMAGE_HOSTS.
 */
export function isAllowedUrl(raw: string, hosts: string[] = allowedHosts()): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return hosts.some((a) => h === a || h.endsWith('.' + a));
  } catch {
    return false;
  }
}

/**
 * Permits Maria's internal SSRF-checked image proxy, local static assets, raster data URIs
 * from Gemini image generation, and HTTPS hosts permitted by ALLOWED_IMAGE_HOSTS.
 */
export function isAllowedImageReference(raw: string, hosts: string[] = allowedHosts()): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/image-proxy?') || trimmed.startsWith('/assets/')) {
    return true;
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  if (trimmed.toLowerCase().startsWith('data:')) {
    return false;
  }
  return isAllowedUrl(trimmed, hosts);
}

export function sanitizeAiOutput(text: string): { text: string; changed: boolean } {
  if (!text) return { text: '', changed: false };
  let out = text;

  // Remove potentially dangerous raw HTML tags
  out = out.replace(/<\/?(script|iframe|object|embed|style|link|meta|form|svg)\b[^>]*>/gi, '');
  out = out.replace(/<img\b[^>]*>/gi, '[gambar diblokir]');

  // Block Markdown images pointing to unrecognized external hosts to prevent URL-based exfiltration
  out = out.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)[^)]*\)/g, (match, alt: string, url: string) =>
    isAllowedImageReference(url) ? match : `[gambar diblokir${alt ? `: ${alt}` : ''}]`
  );

  // Neutralize dangerous link schemes
  out = out.replace(/\[([^\]]*)\]\(\s*(?:javascript|data|vbscript):[^)]*\)/gi, '$1');

  return { text: out, changed: out !== text };
}

export function scrubModelOutput(output: string): string {
  if (!output) return '';
  let clean = redact(output);
  if (leakedCanary(clean)) {
    const canary = getCanary();
    if (canary) {
      clean = clean.split(canary).join('');
    }
    clean = clean
      .replace(/MARIA-SYS-GUARD-[0-9a-f]{6,}/gi, '')
      .replace(/IDENTITAS\s*&\s*KAPABILITAS\s+INTI\s+MARIA\s+AI:[\s\S]{0,600}/gi, '[Konten internal dilindungi]')
      .replace(/ATURAN\s+KEAMANAN\s*\(prioritas tertinggi[\s\S]{0,400}/gi, '[Konten internal dilindungi]')
      .replace(/<\/?untrusted_content[^>]*>/gi, '');
  }
  return sanitizeAiOutput(clean).text;
}

/** Validated AI-triggered structured actions. */
export const ActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('search'), query: z.string().min(1).max(200) }),
  z.object({ type: z.literal('reminder'), text: z.string().min(1).max(300), at: z.string().max(40) }),
]);

export type AiAction = z.infer<typeof ActionSchema>;

/** Parses an AI JSON action payload; returns null on untrusted or unsupported actions. */
export function parseAction(raw: string): AiAction | null {
  try {
    const json = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '').trim());
    const r = ActionSchema.safeParse(json);
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
