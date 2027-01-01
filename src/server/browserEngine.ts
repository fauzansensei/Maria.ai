import { assertSafePublicRemoteUrl, wrapUntrusted } from './security/index.ts';
import { getGeminiClient } from './gemini.ts';

export interface BrowserReaderBlock {
  type: 'heading' | 'paragraph' | 'list';
  text: string;
}

export interface BrowserLink {
  title: string;
  url: string;
}

export interface BrowserPageResult {
  url: string;
  finalUrl: string;
  domain: string;
  siteName: string;
  title: string;
  description: string;
  excerpt: string;
  contentType: string;
  status: number;
  fetchedAt: string;
  blocks: BrowserReaderBlock[];
  text: string;
  links: BrowserLink[];
}

export interface BrowserSearchItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

export interface BrowserSearchResult {
  query: string;
  summary: string;
  results: BrowserSearchItem[];
  searchedAt: string;
}

const MAX_REDIRECTS = 4;
const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_BODY_BYTES = 1_500_000; // 1.5 MB cap to guard memory
const MAX_READER_BLOCKS = 120;
const MAX_READER_TEXT_CHARS = 18_000;
const MAX_LINKS = 24;

const ALLOWED_CONTENT_TYPES = [
  'text/html',
  'application/xhtml+xml',
  'text/plain',
  'text/markdown',
  'application/json',
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '—',
  hellip: '...',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  copy: '©',
  reg: '®',
  trade: '™',
  middot: '·',
  bull: '•',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith('#x')) {
        const code = parseInt(lower.slice(2), 16);
        if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
        return match;
      }
      if (lower.startsWith('#')) {
        const code = parseInt(lower.slice(1), 10);
        if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
        return match;
      }
      return NAMED_ENTITIES[lower] ?? match;
    })
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function stripTagsToText(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function isAllowedHttpUrl(raw: string, base?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || /^(javascript|data|vbscript|file|blob|mailto|tel):/i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = base ? new URL(trimmed, base) : new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

function extractMetaContent(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match?.[1] ? decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim() : '';
}

async function readTextWithByteCap(res: globalThis.Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const raw = await res.text();
    return raw.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.slice(0, remaining));
        totalBytes += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock?.();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

async function safeFetchWithRedirects(
  initialUrl: string,
  timeoutMs: number
): Promise<{ res: globalThis.Response; finalUrl: string }> {
  let currentUrl = (await assertSafePublicRemoteUrl(initialUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: globalThis.Response;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; MariaAI-Browser/1.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,application/json;q=0.8,*/*;q=0.5',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { res, finalUrl: currentUrl };
      }
      const nextCandidate = isAllowedHttpUrl(location, currentUrl);
      if (!nextCandidate) {
        throw new Error('Pengalihan URL mengarah ke protokol yang tidak diizinkan.');
      }
      currentUrl = (await assertSafePublicRemoteUrl(nextCandidate)).toString();
      continue;
    }

    return { res, finalUrl: currentUrl };
  }

  throw new Error('Terlalu banyak pengalihan alamat (redirect).');
}

function parseHtmlToReader(html: string, finalUrl: string): {
  title: string;
  description: string;
  siteName: string;
  blocks: BrowserReaderBlock[];
  links: BrowserLink[];
} {
  const domain = extractDomain(finalUrl);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle =
    extractMetaContent(html, 'og:title') ||
    (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '');
  const title = (rawTitle || domain)
    .replace(/\s*[-–|]\s*Wikipedia.*$/i, '')
    .trim()
    .slice(0, 180) || domain;

  const description = (
    extractMetaContent(html, 'description') ||
    extractMetaContent(html, 'og:description')
  ).slice(0, 360);

  const detectedSiteName =
    extractMetaContent(html, 'og:site_name') ||
    (/wikipedia\.org$/i.test(domain) ? 'Wikipedia' : domain);
  const siteName = detectedSiteName.slice(0, 80);

  // Strip active/noisy sections before extracting reader blocks
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<template[\s\S]*?<\/template>/gi, ' ')
    .replace(/<form[\s\S]*?<\/form>/gi, ' ')
    .replace(/<button[\s\S]*?<\/button>/gi, ' ')
    .replace(/<span[^>]*class="[^"]*mw-editsection[^"]*"[^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<a[^>]*class="[^"]*mw-jump-link[^"]*"[^>]*>[\s\S]*?<\/a>/gi, ' ');

  // Scope directly to main article container (handles Wikipedia/MediaWiki cleanly first)
  let contentScope = '';
  const mwContentIdx = cleaned.search(/id=["']mw-content-text["']/i);
  if (mwContentIdx !== -1) {
    const startTag = cleaned.lastIndexOf('<div', mwContentIdx);
    const tail = startTag !== -1 ? cleaned.slice(startTag) : cleaned.slice(mwContentIdx);
    // Cut off Wikipedia footer/catlinks chrome right below article content
    const cutMatch = tail.search(
      /class=["'][^"']*(?:printfooter|catlinks|mw-hidden-catlinks)[^"']*["']|id=["'](?:catlinks|footer|mw-navigation)["']/i
    );
    contentScope = cutMatch > 200 ? tail.slice(0, cutMatch) : tail;
  } else {
    const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
    const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
    const bodyMatch = cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

    contentScope = bodyMatch?.[1] || cleaned;
    if (articleMatch?.[1] && stripTagsToText(articleMatch[1]).length > 260) {
      contentScope = articleMatch[1];
    } else if (mainMatch?.[1] && stripTagsToText(mainMatch[1]).length > 260) {
      contentScope = mainMatch[1];
    }
  }

  // Always strip nav/header/footer/aside/menu even when inside <main> or <article>
  contentScope = contentScope
    .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, ' ')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<menu\b[^>]*>[\s\S]*?<\/menu>/gi, ' ');

  const NAV_HEADING_RE =
    /^(navigasi|menu navigasi|daftar isi|isi|perkakas|bahasa|tampilan|navigation|contents|tools|languages|appearance|personal tools|views|namespaces|variants)$/i;

  const isMenuLikeListItem = (innerHtml: string, plainText: string): boolean => {
    const words = plainText.split(/\s+/).filter(Boolean);
    const hasSentencePunct = /[.!?;:]/.test(plainText);
    const strippedWithoutLinks = stripTagsToText(
      innerHtml.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ')
    );
    // Pure short link bullet (e.g. "Utama", "Lihat riwayat", "Pranala balik")
    if (words.length <= 4 && !hasSentencePunct && strippedWithoutLinks.length < 4) {
      return true;
    }
    if (words.length <= 2 && !hasSentencePunct) {
      return true;
    }
    return false;
  };

  // Extract structured blocks in document order
  const blocks: BrowserReaderBlock[] = [];
  const seenText = new Set<string>();
  const normalizedTitle = title.toLowerCase();
  let totalChars = 0;

  const blockRegex = /<(h[1-4]|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(contentScope)) !== null) {
    if (blocks.length >= MAX_READER_BLOCKS || totalChars >= MAX_READER_TEXT_CHARS) break;
    const tag = match[1].toLowerCase();
    const innerHtml = match[2];
    const text = stripTagsToText(innerHtml)
      .replace(/\s*\[(sunting|edit|sunting sumber|edit source)\]\s*$/i, '')
      .trim();
    if (!text || text.length < 3) continue;

    if (tag.startsWith('h')) {
      if (NAV_HEADING_RE.test(text)) continue;
      if (text.toLowerCase() === normalizedTitle) continue;
    } else if (tag === 'p') {
      if (text.length < 22 && !/[.?!:]/.test(text)) continue;
    } else if (tag === 'li') {
      if (isMenuLikeListItem(innerHtml, text)) continue;
    }

    const dedupeKey = text.toLowerCase().slice(0, 120);
    if (seenText.has(dedupeKey)) continue;
    seenText.add(dedupeKey);

    const type: BrowserReaderBlock['type'] = tag.startsWith('h')
      ? 'heading'
      : tag === 'li'
      ? 'list'
      : 'paragraph';
    const clipped = text.slice(0, 1800);
    blocks.push({ type, text: clipped });
    totalChars += clipped.length;
  }

  // Fallback for sites using div-based layouts
  if (blocks.length < 2) {
    const plainFallback = stripTagsToText(contentScope);
    if (plainFallback) {
      const parts = plainFallback.split(/(?<=[.!?])\s+/).reduce<string[]>((acc, sentence) => {
        const last = acc[acc.length - 1];
        if (!last || last.length + sentence.length > 420) {
          acc.push(sentence);
        } else {
          acc[acc.length - 1] = `${last} ${sentence}`;
        }
        return acc;
      }, []);
      for (const part of parts.slice(0, 24)) {
        if (part.trim().length > 20) {
          blocks.push({ type: 'paragraph', text: part.trim().slice(0, 1200) });
        }
      }
    }
  }

  // Extract safe clickable outbound/internal links
  const links: BrowserLink[] = [];
  const seenUrls = new Set<string>([finalUrl]);
  const linkRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(contentScope)) !== null) {
    if (links.length >= MAX_LINKS) break;
    const rawHref = linkMatch[1];
    if (rawHref.startsWith('#') || /action=edit|Special:|Istimewa:/i.test(rawHref)) continue;
    const resolved = isAllowedHttpUrl(rawHref, finalUrl);
    if (!resolved || seenUrls.has(resolved)) continue;
    const label = stripTagsToText(linkMatch[2]);
    if (!label || label.length < 4 || label.length > 140) continue;
    seenUrls.add(resolved);
    links.push({ title: label, url: resolved });
  }

  return { title, description, siteName, blocks, links };
}

export async function fetchSafeWebPage(
  rawUrl: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<BrowserPageResult> {
  const normalizedInput = /^https?:\/\//i.test(rawUrl.trim())
    ? rawUrl.trim()
    : `https://${rawUrl.trim()}`;

  const checkedUrl = isAllowedHttpUrl(normalizedInput);
  if (!checkedUrl) {
    throw new Error('Alamat URL tidak valid. Gunakan tautan http:// atau https:// yang aman.');
  }

  const { res, finalUrl } = await safeFetchWithRedirects(checkedUrl, timeoutMs);
  const contentTypeRaw = (res.headers.get('content-type') || 'text/plain').toLowerCase();
  const baseType = contentTypeRaw.split(';')[0].trim();

  if (!ALLOWED_CONTENT_TYPES.some((allowed) => baseType === allowed || baseType.endsWith('+json'))) {
    throw new Error(
      `Jenis konten halaman (${baseType || 'tidak dikenal'}) tidak didukung oleh pembaca teks browser.`
    );
  }

  const rawBody = await readTextWithByteCap(res, MAX_BODY_BYTES);
  const domain = extractDomain(finalUrl);

  let title = domain;
  let description = '';
  let siteName = domain;
  let blocks: BrowserReaderBlock[] = [];
  let links: BrowserLink[] = [];

  if (baseType === 'text/html' || baseType === 'application/xhtml+xml') {
    const parsed = parseHtmlToReader(rawBody, finalUrl);
    title = parsed.title;
    description = parsed.description;
    siteName = parsed.siteName;
    blocks = parsed.blocks;
    links = parsed.links;
  } else if (baseType === 'application/json' || baseType.endsWith('+json')) {
    let formatted = rawBody.slice(0, 12_000);
    try {
      formatted = JSON.stringify(JSON.parse(rawBody), null, 2).slice(0, 12_000);
    } catch {}
    blocks = [{ type: 'paragraph', text: formatted }];
    title = `JSON · ${domain}`;
  } else {
    const lines = rawBody
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .split(/\r?\n\r?\n+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length > 0)
      .slice(0, MAX_READER_BLOCKS);
    blocks = lines.map((line) => ({ type: 'paragraph', text: line.slice(0, 1600) }));
    title = domain;
  }

  const text = blocks
    .map((b) => (b.type === 'list' ? `• ${b.text}` : b.text))
    .join('\n\n')
    .slice(0, 16_000);

  const excerpt = (description || text.slice(0, 240)).trim();

  return {
    url: checkedUrl,
    finalUrl,
    domain,
    siteName,
    title,
    description,
    excerpt,
    contentType: baseType,
    status: res.status,
    fetchedAt: new Date().toISOString(),
    blocks,
    text,
    links,
  };
}

const SEARCH_CACHE_TTL_MS = 5 * 60_000;
const MAX_SEARCH_CACHE = 80;
const searchCache = new Map<string, { expiresAt: number; data: BrowserSearchResult }>();
let geminiSearchCooldownUntil = 0;

function readSearchCache(key: string): BrowserSearchResult | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return hit.data;
}

function writeSearchCache(key: string, data: BrowserSearchResult): void {
  if (searchCache.size >= MAX_SEARCH_CACHE) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, data });
}

function isQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  return (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('exceeded your current quota') ||
    raw.toLowerCase().includes('rate limit')
  );
}

function decodeDuckDuckGoHref(rawHref: string): string | null {
  const cleaned = decodeHtmlEntities(rawHref).trim();
  if (!cleaned) return null;
  const full = cleaned.startsWith('//') ? `https:${cleaned}` : cleaned;
  try {
    const parsed = new URL(full, 'https://duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) {
      return isAllowedHttpUrl(uddg);
    }
    if (parsed.hostname.includes('duckduckgo.com')) return null;
    return isAllowedHttpUrl(parsed.toString());
  } catch {
    return null;
  }
}

async function searchViaDuckDuckGo(query: string): Promise<BrowserSearchResult | null> {
  try {
    const endpoint = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const { res } = await safeFetchWithRedirects(endpoint, 8000);
    if (!res.ok) return null;

    const html = await readTextWithByteCap(res, 600_000);
    const results: BrowserSearchItem[] = [];
    const seen = new Set<string>();

    const blockRegex = /<div[^>]*class="[^"]*\bresult\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && results.length < 10) {
      const chunk = match[1];
      const linkMatch = chunk.match(
        /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
      );
      if (!linkMatch) continue;
      const safeUrl = decodeDuckDuckGoHref(linkMatch[1]);
      if (!safeUrl || seen.has(safeUrl)) continue;
      seen.add(safeUrl);

      const snippetMatch = chunk.match(
        /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i
      );
      const title = stripTagsToText(linkMatch[2]).slice(0, 140) || extractDomain(safeUrl);
      const snippet = stripTagsToText(snippetMatch?.[1] || snippetMatch?.[2] || '').slice(0, 260);

      results.push({
        title,
        url: safeUrl,
        domain: extractDomain(safeUrl),
        snippet,
      });
    }

    // Fallback simpler anchor scan if class layout varies
    if (results.length === 0) {
      const simpleRegex =
        /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = simpleRegex.exec(html)) !== null && results.length < 10) {
        const safeUrl = decodeDuckDuckGoHref(m[1]);
        if (!safeUrl || seen.has(safeUrl)) continue;
        seen.add(safeUrl);
        results.push({
          title: stripTagsToText(m[2]).slice(0, 140) || extractDomain(safeUrl),
          url: safeUrl,
          domain: extractDomain(safeUrl),
          snippet: '',
        });
      }
    }

    if (results.length === 0) return null;

    const topSummary = results
      .slice(0, 2)
      .map((r) => (r.snippet ? `${r.title}: ${r.snippet}` : r.title))
      .join('\n');

    return {
      query,
      summary: topSummary.slice(0, 700),
      results,
      searchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function searchViaWikipedia(query: string): Promise<BrowserSearchResult | null> {
  const hosts = ['id.wikipedia.org', 'en.wikipedia.org'];
  const results: BrowserSearchItem[] = [];
  const seen = new Set<string>();

  for (const host of hosts) {
    if (results.length >= 8) break;
    try {
      const endpoint = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        query
      )}&srlimit=6&utf8=1&format=json`;
      const { res } = await safeFetchWithRedirects(endpoint, 7000);
      if (!res.ok) continue;
      const raw = await readTextWithByteCap(res, 250_000);
      const data = JSON.parse(raw);
      const items: any[] = Array.isArray(data?.query?.search) ? data.query.search : [];

      for (const item of items) {
        const pageTitle = String(item?.title || '').trim();
        if (!pageTitle) continue;
        const pageUrl = `https://${host}/wiki/${encodeURIComponent(pageTitle.replace(/\s+/g, '_'))}`;
        const safeUrl = isAllowedHttpUrl(pageUrl);
        if (!safeUrl || seen.has(safeUrl)) continue;
        seen.add(safeUrl);

        results.push({
          title: pageTitle.slice(0, 140),
          url: safeUrl,
          domain: host,
          snippet: stripTagsToText(String(item?.snippet || '')).slice(0, 260),
        });
      }
      if (results.length > 0) break;
    } catch {
      continue;
    }
  }

  if (results.length === 0) return null;

  return {
    query,
    summary: results[0].snippet || `Menampilkan artikel terkait "${query}" dari Wikipedia.`,
    results: results.slice(0, 10),
    searchedAt: new Date().toISOString(),
  };
}

export async function searchWebViaBrowser(query: string): Promise<BrowserSearchResult> {
  const cleanQuery = query.trim().slice(0, 300);
  if (!cleanQuery) {
    throw new Error('Kata kunci pencarian tidak boleh kosong.');
  }

  const cacheKey = cleanQuery.toLowerCase();
  const cached = readSearchCache(cacheKey);
  if (cached) return cached;

  let sawQuota = false;

  // 1. Primary: Gemini Google Search grounding (skipped temporarily while in 429 cooldown)
  if (Date.now() >= geminiSearchCooldownUntil) {
    try {
      const ai = getGeminiClient();
      const models = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];

      for (const model of models) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Carikan informasi terbaru dan terpercaya di web untuk kata kunci: "${cleanQuery}".
Berikan ringkasan singkat, padat, dan faktual (maksimal 2-3 paragraf pendek) dalam bahasa yang sama dengan kata kunci pengguna. Jangan gunakan emoji.`,
                  },
                ],
              },
            ],
            config: {
              tools: [{ googleSearch: {} }],
            },
          });

          const summary = String(
            response?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') || ''
          )
            .trim()
            .slice(0, 2500);

          const metadata = response?.candidates?.[0]?.groundingMetadata as any;
          const chunks: any[] = Array.isArray(metadata?.groundingChunks)
            ? metadata.groundingChunks
            : [];
          const supports: any[] = Array.isArray(metadata?.groundingSupports)
            ? metadata.groundingSupports
            : [];

          const results: BrowserSearchItem[] = [];
          const seen = new Set<string>();

          chunks.forEach((chunk: any, idx: number) => {
            const rawUri = chunk?.web?.uri;
            const safeUrl = isAllowedHttpUrl(String(rawUri || ''));
            if (!safeUrl || seen.has(safeUrl)) return;
            seen.add(safeUrl);

            const matchingSupport = supports.find(
              (sup: any) =>
                Array.isArray(sup?.groundingChunkIndices) &&
                sup.groundingChunkIndices.includes(idx) &&
                sup?.segment?.text
            );

            const domain = extractDomain(safeUrl);
            const title = String(chunk?.web?.title || domain).trim().slice(0, 140);
            const snippet = String(matchingSupport?.segment?.text || '').trim().slice(0, 260);

            results.push({
              title,
              url: safeUrl,
              domain,
              snippet,
            });
          });

          if (summary || results.length > 0) {
            const payload: BrowserSearchResult = {
              query: cleanQuery,
              summary,
              results: results.slice(0, 12),
              searchedAt: new Date().toISOString(),
            };
            writeSearchCache(cacheKey, payload);
            return payload;
          }
        } catch (err) {
          if (isQuotaError(err)) {
            sawQuota = true;
            geminiSearchCooldownUntil = Date.now() + 90_000;
            break;
          }
        }
      }
    } catch (err) {
      if (isQuotaError(err)) {
        sawQuota = true;
        geminiSearchCooldownUntil = Date.now() + 90_000;
      }
    }
  } else {
    sawQuota = true;
  }

  // 2. Fallback 1: Live public web search (DuckDuckGo HTML)
  const ddgResult = await searchViaDuckDuckGo(cleanQuery);
  if (ddgResult && ddgResult.results.length > 0) {
    writeSearchCache(cacheKey, ddgResult);
    return ddgResult;
  }

  // 3. Fallback 2: Wikipedia public search API (ID -> EN)
  const wikiResult = await searchViaWikipedia(cleanQuery);
  if (wikiResult && wikiResult.results.length > 0) {
    writeSearchCache(cacheKey, wikiResult);
    return wikiResult;
  }

  if (sawQuota) {
    throw new Error(
      'Batas kuota pencarian AI (429) sedang penuh sementara dan pencarian cadangan belum menemukan hasil. Coba lagi sebentar atau buka alamat situs langsung (mis. id.wikipedia.org).'
    );
  }
  throw new Error('Tidak dapat mengambil hasil pencarian web saat ini. Silakan coba lagi atau ketik alamat situs langsung.');
}

const URL_EXTRACT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]()]+/i;
const BROWSE_INTENT_RE =
  /\b(buka|baca|cek|lihat|ringkas|rangkum|jelaskan|analisa|analisis|isi|apa isi|summary|summarize|read|open|check|browse)\b/i;

const WEATHER_QUERY_RE =
  /\b(cuaca|suhu|hujan|prakiraan|panas|dingin|mendung|berawan|angin|kelembapan|weather|forecast|temperature|rain)\b/i;

const LIVE_SEARCH_INTENT_RE =
  /\b(terbaru|hari ini|sekarang|saat ini|berita|news|harga|kurs|skor|jadwal|trending|update|rilis|versi|siapa|kapan|dimana|di mana|berapa|cari|carikan|browser|browsing|googling|search|latest|today|current|price|score|release)\b/i;

const CASUAL_GREETING_RE =
  /^(halo|hai|hi|hello|hey|p|ping|pagi|siang|sore|malam|assalamualaikum|terima kasih|makasih|thanks|ok|oke|sip|baik|siap|test|tes)[.!?\s]*$/i;

const WMO_WEATHER_ID: Record<number, string> = {
  0: 'Cerah',
  1: 'Umumnya cerah',
  2: 'Berawan sebagian',
  3: 'Berawan / Mendung',
  45: 'Berkabut',
  48: 'Kabut tebal',
  51: 'Gerimis ringan',
  53: 'Gerimis sedang',
  55: 'Gerimis lebat',
  61: 'Hujan ringan',
  63: 'Hujan sedang',
  65: 'Hujan lebat',
  71: 'Salju ringan',
  73: 'Salju sedang',
  75: 'Salju lebat',
  80: 'Hujan lokal ringan',
  81: 'Hujan lokal sedang',
  82: 'Hujan lokal deras',
  95: 'Hujan disertai petir',
  96: 'Hujan petir & es ringan',
  99: 'Hujan petir & es lebat',
};

const TIMEZONE_DEFAULT_CITY: Record<string, { name: string; lat: number; lon: number }> = {
  'Asia/Jakarta': { name: 'Jakarta', lat: -6.2088, lon: 106.8456 },
  'Asia/Pontianak': { name: 'Pontianak', lat: -0.0263, lon: 109.3425 },
  'Asia/Makassar': { name: 'Makassar', lat: -5.1477, lon: 119.4327 },
  'Asia/Ujung_Pandang': { name: 'Makassar', lat: -5.1477, lon: 119.4327 },
  'Asia/Jayapura': { name: 'Jayapura', lat: -2.5916, lon: 140.669 },
  'Asia/Singapore': { name: 'Singapore', lat: 1.3521, lon: 103.8198 },
  'Asia/Kuala_Lumpur': { name: 'Kuala Lumpur', lat: 3.139, lon: 101.6869 },
  'Asia/Tokyo': { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
  'Europe/London': { name: 'London', lat: 51.5072, lon: -0.1276 },
};

function extractCityCandidateFromWeatherQuery(text: string): string | null {
  const cleaned = text.replace(/[?.!,]+$/g, '').trim();
  const explicitMatch =
    cleaned.match(/\b(?:di|in|at|kota|wilayah)\s+([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ\s-]{1,36})/i) ||
    cleaned.match(/(?:cuaca|suhu|prakiraan|weather|forecast)\s+(?:kota\s+)?([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ\s-]{1,36})/i);
  if (!explicitMatch?.[1]) return null;
  const candidate = explicitMatch[1]
    .replace(/\b(hari ini|sekarang|saat ini|besok|malam ini|pagi ini|siang ini|sore ini|terkini|terbaru|today|now|tonight|tomorrow)\b/gi, '')
    .trim();
  if (candidate.length < 2) return null;
  return candidate;
}

async function fetchLiveWeatherContext(
  text: string,
  options?: { location?: { latitude: number; longitude: number }; timeZone?: string }
): Promise<string> {
  try {
    let lat: number | null = null;
    let lon: number | null = null;
    let placeLabel = '';
    let isEstimatedFromTz = false;

    const cityQuery = extractCityCandidateFromWeatherQuery(text);
    if (cityQuery) {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        cityQuery
      )}&count=1&language=id&format=json`;
      const { res: geoRes } = await safeFetchWithRedirects(geoUrl, 4500);
      if (geoRes.ok) {
        const geoRaw = await readTextWithByteCap(geoRes, 60_000);
        const geoData = JSON.parse(geoRaw);
        const top = geoData?.results?.[0];
        if (typeof top?.latitude === 'number' && typeof top?.longitude === 'number') {
          lat = top.latitude;
          lon = top.longitude;
          placeLabel = [top.name, top.admin1, top.country].filter(Boolean).join(', ');
        }
      }
    }

    if (lat === null || lon === null) {
      if (
        options?.location &&
        typeof options.location.latitude === 'number' &&
        typeof options.location.longitude === 'number'
      ) {
        lat = options.location.latitude;
        lon = options.location.longitude;
        placeLabel = `Koordinat perangkat (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
      } else {
        const tzKey = options?.timeZone || 'Asia/Jakarta';
        const tzFallback = TIMEZONE_DEFAULT_CITY[tzKey] || TIMEZONE_DEFAULT_CITY['Asia/Jakarta'];
        lat = tzFallback.lat;
        lon = tzFallback.lon;
        placeLabel = `${tzFallback.name} (perkiraan zona waktu ${tzKey})`;
        isEstimatedFromTz = true;
      }
    }

    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      String(lat)
    )}&longitude=${encodeURIComponent(
      String(lon)
    )}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto`;
    const { res: wRes } = await safeFetchWithRedirects(weatherUrl, 5000);
    if (!wRes.ok) return '';

    const wRaw = await readTextWithByteCap(wRes, 80_000);
    const wData = JSON.parse(wRaw);
    const cur = wData?.current;
    const daily = wData?.daily;
    if (!cur || typeof cur.temperature_2m !== 'number') return '';

    const condition = WMO_WEATHER_ID[Number(cur.weather_code)] || 'Kondisi bervariasi';
    const maxTemp = daily?.temperature_2m_max?.[0];
    const minTemp = daily?.temperature_2m_min?.[0];
    const rainProb = daily?.precipitation_probability_max?.[0];

    const lines = [
      `Sumber: Browser Bawaan Maria (Open-Meteo Live Weather API)`,
      `Lokasi: ${placeLabel}`,
      isEstimatedFromTz
        ? `Catatan: Lokasi perangkat belum diizinkan GPS, jadi otomatis memakai acuan zona waktu. Sampaikan status cuaca ini terlebih dahulu, lalu tawarkan mengecek kota lain bila pengguna berada di kota berbeda.`
        : `Catatan: Lokasi sesuai permintaan / perangkat.`,
      `Kondisi saat ini: ${condition}`,
      `Suhu udara: ${cur.temperature_2m}°C (terasa seperti ${cur.apparent_temperature ?? cur.temperature_2m}°C)`,
      `Kelembapan: ${cur.relative_humidity_2m ?? '-'}%`,
      `Kecepatan angin: ${cur.wind_speed_10m ?? '-'} km/jam`,
      maxTemp !== undefined && minTemp !== undefined
        ? `Prakiraan suhu hari ini: ${minTemp}°C – ${maxTemp}°C`
        : '',
      rainProb !== undefined ? `Peluang hujan hari ini: ${rainProb}%` : '',
      `Waktu data: ${cur.time || new Date().toISOString()}`,
    ].filter(Boolean);

    return `\n\nKONTEKS HASIL BROWSER BAWAAN MARIA (DATA CUACA LIVE):\n${wrapUntrusted(lines.join('\n'), 'browser_weather')}`;
  } catch {
    return '';
  }
}

export interface AutoBrowserChatOptions {
  location?: { latitude: number; longitude: number };
  timeZone?: string;
  mode?: string;
}

/**
 * Automatic built-in browser hook for chat:
 * 1) Pasted public http(s) URL -> fetches & reads page via safe reader
 * 2) Weather question -> fetches live weather via Open-Meteo (works without Gemini search quota or GPS prompt!)
 * 3) Live / factual web search question (or Maria Web mode) -> searches DuckDuckGo / Wikipedia automatically
 */
export async function maybeFetchBrowserContextForChat(
  lastUserText: string,
  options?: AutoBrowserChatOptions
): Promise<string> {
  const trimmed = (lastUserText || '').trim();
  if (!trimmed || trimmed.length < 3 || CASUAL_GREETING_RE.test(trimmed)) return '';

  // 1. Pasted URL in user message
  const urlMatch = trimmed.match(URL_EXTRACT_RE);
  if (urlMatch) {
    const candidateUrl = urlMatch[0].replace(/[.,;!?)]+$/, '');
    const host = extractDomain(candidateUrl);
    if (
      !/\.(png|jpe?g|gif|webp|mp4|mp3|wav|pdf|zip|exe|apk|dmg)(\?|$)/i.test(candidateUrl) &&
      !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host) &&
      (BROWSE_INTENT_RE.test(trimmed) || trimmed.length <= 260)
    ) {
      try {
        const page = await fetchSafeWebPage(candidateUrl, 5500);
        if (page.text && page.text.length >= 40) {
          const snippet = [
            `Judul Halaman: ${page.title}`,
            `URL: ${page.finalUrl}`,
            `Domain: ${page.domain}`,
            '',
            page.text.slice(0, 6500),
          ].join('\n');
          return `\n\nKONTEKS HASIL BROWSER BAWAAN MARIA (DIBACA OTOMATIS):\n${wrapUntrusted(snippet, `browser_page:${page.domain}`)}`;
        }
      } catch {
        // Fall through gracefully
      }
    }
  }

  // 2. Live Weather lookup (works even when Gemini search quota is 429 or GPS not set!)
  if (WEATHER_QUERY_RE.test(trimmed)) {
    const weatherCtx = await fetchLiveWeatherContext(trimmed, options);
    if (weatherCtx) return weatherCtx;
  }

  // 3. Automatic live web search via built-in browser (DuckDuckGo -> Wikipedia fallback, zero Gemini quota!)
  const shouldAutoSearch =
    LIVE_SEARCH_INTENT_RE.test(trimmed) ||
    (options?.mode === 'search' && trimmed.length >= 8 && trimmed.length <= 220);

  if (shouldAutoSearch) {
    const cacheKey = trimmed.toLowerCase().slice(0, 300);
    const cached = readSearchCache(cacheKey);
    const searchResult =
      cached ||
      (await searchViaDuckDuckGo(trimmed)) ||
      (await searchViaWikipedia(trimmed));

    if (searchResult && searchResult.results.length > 0) {
      if (!cached) writeSearchCache(cacheKey, searchResult);
      const formatted = searchResult.results
        .slice(0, 6)
        .map(
          (r, i) =>
            `${i + 1}. ${r.title}\n   URL: ${r.url}\n   Ringkasan: ${r.snippet || '(tanpa cuplikan)'}`
        )
        .join('\n\n');
      const block = `Query pencarian Browser Maria: "${trimmed}"\n\n${formatted}`;
      return `\n\nKONTEKS HASIL PENCARIAN BROWSER BAWAAN MARIA (LIVE WEB):\n${wrapUntrusted(block, 'browser_search')}`;
    }
  }

  return '';
}
