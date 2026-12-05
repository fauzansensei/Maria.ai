// Redacts sensitive credentials (API keys, JWTs, private keys, Bearer tokens) from logs and responses.

const SECRET_PATTERNS: Array<[RegExp, string | ((...args: string[]) => string)]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]'],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]'],
  [/AIza[0-9A-Za-z_-]{35}/g, '[REDACTED_GOOGLE_KEY]'],
  [/sk-[A-Za-z0-9_-]{16,}/g, '[REDACTED_API_KEY]'],
  [/gh[pousr]_[A-Za-z0-9]{20,}/g, '[REDACTED_GITHUB_TOKEN]'],
  [/github_pat_[A-Za-z0-9_]{20,}/g, '[REDACTED_GITHUB_TOKEN]'],
  [/AKIA[0-9A-Z]{16}/g, '[REDACTED_AWS_KEY]'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/g, '[REDACTED_SLACK_TOKEN]'],
  [/Bearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi, 'Bearer [REDACTED]'],
  [/([?&](?:key|api_key|apikey|token|secret|access_token|auth)=)[^&\s]+/gi, '$1[REDACTED]'],
  [/("(?:authToken|apiKey|geminiApiKey|token|secret|authorization|password|passwd)"\s*:\s*")[^"]+(")/gi, '$1[REDACTED]$2'],
  [/(api[_-]?key|secret|token|password|passwd)(["'\s]*[:=]["'\s]*)[^\s"',;]{6,}/gi, '$1$2[REDACTED]'],
];

const SENSITIVE_KEY_RE = /key|secret|token|password|passwd|authorization|cookie|private_key/i;

export function redact(input: string): string {
  if (!input) return '';
  let out = String(input);
  for (const [re, replacement] of SECRET_PATTERNS) {
    out = out.replace(re, replacement as string);
  }
  return out;
}

export const redactSecrets = redact;

/** Recursively redacts secrets and sensitive field values in objects and arrays before logging. */
export function redactDeep<T>(value: T, depth = 0): T {
  if (depth > 6) return value;
  if (typeof value === 'string') return redact(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : redactDeep(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

export function redactError(err: unknown, fallback = 'Terjadi kesalahan sistem.'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const cleaned = redact(raw || fallback).trim();
  return cleaned.slice(0, 500) || fallback;
}

/**
 * Strictly reads server-side Gemini API key without ever falling back to VITE_* browser variables.
 */
export function getServerGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}
