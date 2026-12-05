import DOMPurify from 'dompurify';
import { z } from 'zod';
import { auth } from './firebaseAuth.ts';

/**
 * Automatically attaches the signed-in user's Firebase ID Token as `Authorization: Bearer <token>`
 * to server API calls so the backend can verify identity cryptographically without trusting body UIDs.
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const hadExplicitAuth = headers.has('Authorization');
  try {
    const user = auth.currentUser;
    if (user && !hadExplicitAuth) {
      const token = await user.getIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
  } catch {
    // Proceed gracefully as guest if token retrieval fails offline
  }

  const res = await fetch(input, {
    ...init,
    headers,
  });

  if (res.status === 401 && !hadExplicitAuth && auth.currentUser) {
    try {
      const freshToken = await auth.currentUser.getIdToken(true);
      if (freshToken) {
        const retryHeaders = new Headers(init.headers || {});
        retryHeaders.set('Authorization', `Bearer ${freshToken}`);
        return fetch(input, {
          ...init,
          headers: retryHeaders,
        });
      }
    } catch {}
  }

  return res;
}

export async function getAuthBearerToken(): Promise<string | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
}

/**
 * Sanitizes any HTML markup cleanly via DOMPurify before rendering or injecting.
 */
export function sanitizeHtml(dirtyHtml: string): string {
  if (!dirtyHtml || typeof dirtyHtml !== 'string') return '';
  return DOMPurify.sanitize(dirtyHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'meta', 'base'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'formaction'],
  });
}

/**
 * Validates and sanitizes clickable URLs in Markdown and action cards.
 * Blocks javascript:, data:, vbscript:, file:, and malformed schemes.
 */
export function sanitizeSafeHref(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /^[\u0000-\u0020]*(?:javascript|vbscript|data|file):/i.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Validates external launch targets (Windows Open), strictly permitting public http(s)
 * URLs and blocking local/private network targets and embedded credentials.
 */
export function sanitizeExternalLaunchUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /^[\u0000-\u0020]*(?:javascript|vbscript|data|file):/i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

const TRUSTED_MARKDOWN_IMAGE_HOSTS = new Set([
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'images.unsplash.com',
  'raw.githubusercontent.com',
  'user-images.githubusercontent.com',
  'avatars.githubusercontent.com',
  'lh3.googleusercontent.com',
]);

/**
 * Prevents untrusted remote tracking pixels or executable SVG data URLs inside AI-emitted markdown images.
 */
export function isAllowedMarkdownImageUrl(rawSrc?: string | null): boolean {
  if (!rawSrc || typeof rawSrc !== 'string') return false;
  const src = rawSrc.trim();
  if (!src) return false;

  // Allow safe internal proxy & local assets
  if (src.startsWith('/api/image-proxy?') || src.startsWith('/assets/')) {
    return true;
  }

  // Allow safe raster inline data URIs (never svg+xml from untrusted markdown)
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(src)) {
    return true;
  }
  if (src.toLowerCase().startsWith('data:')) {
    return false;
  }

  try {
    const parsed = new URL(src, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
      return true;
    }
    return TRUSTED_MARKDOWN_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export const launchActionSchema = z.object({
  type: z.enum(['youtube_music', 'youtube', 'discord', 'spotify', 'web']),
  title: z.string().min(1).max(160),
  subtitle: z.string().max(160).optional(),
  url: z.string().min(1).max(2048).refine((val) => sanitizeExternalLaunchUrl(val) !== null, {
    message: 'URL peluncuran tidak aman atau tidak valid.',
  }),
  statusText: z.string().min(1).max(160),
  icon: z.enum([
    'youtube',
    'youtube_music',
    'discord',
    'spotify',
    'google',
    'instagram',
    'tiktok',
    'whatsapp',
    'github',
    'twitter',
    'web',
  ]),
});
