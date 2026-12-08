import { assertSafePublicRemoteUrl } from './security/index.ts';
import { generateAiImage, getGeminiClient } from './gemini.ts';

export interface VisualSearchRequest {
  query: string;
  type?: 'diagram' | 'photo';
  caption?: string;
  sourceHint?: string;
  sourceUrls?: string[];
}

export interface VisualSearchResult {
  imageUrl: string;
  sourceName: string;
  sourceUrl?: string;
  isDiagram: boolean;
}

const visualCache = new Map<string, VisualSearchResult>();

function stripHtmlTags(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildProxyUrl(targetUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(targetUrl)}`;
}

function isLikelyIconOrTrackingUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /favicon|sprite|spacer|1x1|pixel|tracking|avatar|badge|logo[-_.]?(small|mini|icon)?\.(png|svg|ico)|\.ico(\?|$)/i.test(
      lower
    ) || lower.startsWith('data:')
  );
}

async function verifyImageReachable(url: string): Promise<boolean> {
  try {
    await assertSafePublicRemoteUrl(url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; MariaAI-Visual/1.0; +https://maria-ai.local)',
        Accept: 'image/*,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const cType = (res.headers.get('content-type') || '').toLowerCase();
    if (!cType.startsWith('image/')) return false;
    const contentLen = Number(res.headers.get('content-length') || '0');
    if (contentLen > 0 && contentLen < 1200) return false;
    return true;
  } catch {
    return false;
  }
}

function prettifyDomainName(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, '');
    const base = host.split('.')[0] || host;
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return 'Sumber Web';
  }
}

async function searchGroundedPageImages(
  sourceUrls: string[],
  query: string,
  preferDiagram: boolean
): Promise<VisualSearchResult | null> {
  const candidates = sourceUrls.slice(0, 3);
  const queryTerms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  for (const pageUrl of candidates) {
    try {
      const parsed = await assertSafePublicRemoteUrl(pageUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(parsed.toString(), {
        redirect: 'error',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const cType = (res.headers.get('content-type') || '').toLowerCase();
      if (!cType.includes('text/html')) continue;

      const html = (await res.text()).slice(0, 120000);

      // Look for inline article images matching query keywords first, then og:image
      const imgMatches: string[] = [];
      const imgTagRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
      let m: RegExpExecArray | null;
      while ((m = imgTagRegex.exec(html)) !== null) {
        const tag = m[0].toLowerCase();
        const rawSrc = m[1];
        if (!rawSrc || isLikelyIconOrTrackingUrl(rawSrc)) continue;
        const altMatch = tag.match(/alt=["']([^"']*)["']/i)?.[1] || '';
        const combined = `${rawSrc.toLowerCase()} ${altMatch}`;
        const hits = queryTerms.filter((t) => combined.includes(t)).length;
        if (hits >= 1) {
          imgMatches.push(rawSrc);
        }
      }

      const ogMatch =
        html.match(
          /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
        )?.[1] ||
        html.match(
          /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i
        )?.[1] ||
        html.match(
          /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i
        )?.[1];

      const orderedUrls = [...imgMatches, ...(ogMatch ? [ogMatch] : [])];
      for (const candidateSrc of orderedUrls) {
        let absUrl: string;
        try {
          absUrl = new URL(candidateSrc, parsed.toString()).toString();
        } catch {
          continue;
        }
        if (isLikelyIconOrTrackingUrl(absUrl)) continue;
        const ok = await verifyImageReachable(absUrl);
        if (ok) {
          return {
            imageUrl: buildProxyUrl(absUrl),
            sourceName: prettifyDomainName(parsed.toString()),
            sourceUrl: parsed.toString(),
            isDiagram: preferDiagram,
          };
        }
      }
    } catch {
      // Try next grounded URL
    }
  }
  return null;
}

async function searchWikimediaCommons(
  query: string,
  preferDiagram: boolean
): Promise<VisualSearchResult | null> {
  try {
    const searchQuery =
      preferDiagram && !/diagram|chart|scheme|flow|map|cycle|architecture/i.test(query)
        ? `${query} diagram`
        : query;

    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      searchQuery
    )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1024&format=json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'MariaAI-Visual/1.0 (https://maria-ai.local)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}) as any[];
    if (pages.length === 0) return null;

    const allowedMimes = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/svg+xml',
    ]);

    const scored = pages
      .map((page) => {
        const info = page?.imageinfo?.[0];
        if (!info) return null;
        const mime = String(info.mime || '').toLowerCase();
        if (!allowedMimes.has(mime)) return null;
        const width = Number(info.width || 0);
        const height = Number(info.height || 0);
        if (mime !== 'image/svg+xml' && (width < 280 || height < 180)) return null;
        const title = String(page.title || '').toLowerCase();
        if (/icon|favicon|logo|button|flag_of_/i.test(title) && !/logo|flag/i.test(query)) {
          return null;
        }
        const imgUrl = info.thumburl || info.url;
        if (!imgUrl) return null;

        let score = 0;
        if (preferDiagram) {
          if (mime === 'image/svg+xml') score += 5;
          if (/diagram|flow|attack|architecture|network|scheme|structure|cycle/i.test(title)) {
            score += 4;
          }
        } else {
          if (mime === 'image/jpeg' || mime === 'image/png') score += 3;
          if (width >= 600) score += 2;
        }
        return { page, info, imgUrl, score, mime };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    if (!best) return null;

    const artist = stripHtmlTags(best.info?.extmetadata?.Artist?.value);
    const credit = stripHtmlTags(best.info?.extmetadata?.Credit?.value);
    const cleanCredit =
      artist && artist.length <= 45
        ? `Wikimedia Commons (${artist})`
        : credit && credit.length <= 45
        ? credit
        : 'Wikimedia Commons';

    return {
      imageUrl: buildProxyUrl(best.imgUrl),
      sourceName: cleanCredit,
      sourceUrl: best.info.descriptionurl || 'https://commons.wikimedia.org',
      isDiagram: preferDiagram || best.mime === 'image/svg+xml',
    };
  } catch {
    return null;
  }
}

async function searchWikipediaPageImage(
  query: string,
  preferDiagram: boolean
): Promise<VisualSearchResult | null> {
  const endpoints = ['https://id.wikipedia.org', 'https://en.wikipedia.org'];
  for (const base of endpoints) {
    try {
      const apiUrl = `${base}/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        query
      )}&gsrlimit=4&prop=pageimages|info&piprop=thumbnail&pithumbsize=1024&inprop=url&format=json`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(apiUrl, {
        headers: { 'User-Agent': 'MariaAI-Visual/1.0 (https://maria-ai.local)' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {}) as any[];
      pages.sort((a, b) => (a.index || 99) - (b.index || 99));

      for (const page of pages) {
        const thumb = page?.thumbnail?.source;
        if (!thumb || isLikelyIconOrTrackingUrl(thumb)) continue;
        return {
          imageUrl: buildProxyUrl(thumb),
          sourceName: base.includes('id.') ? 'Wikipedia Indonesia' : 'Wikipedia',
          sourceUrl: page.fullurl || base,
          isDiagram: preferDiagram,
        };
      }
    } catch {
      // Try next language edition
    }
  }
  return null;
}

async function searchOpenverseImage(
  query: string,
  preferDiagram: boolean
): Promise<VisualSearchResult | null> {
  try {
    const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
      query
    )}&page_size=5`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'MariaAI-Visual/1.0 (https://maria-ai.local)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    for (const item of results) {
      const targetUrl = item?.thumbnail || item?.url;
      if (!targetUrl || isLikelyIconOrTrackingUrl(targetUrl)) continue;
      const ok = await verifyImageReachable(targetUrl);
      if (!ok) continue;
      return {
        imageUrl: buildProxyUrl(targetUrl),
        sourceName: item?.creator
          ? `${item.creator} (${item.source || 'Openverse'})`
          : item?.source || 'Openverse',
        sourceUrl: item?.foreign_landing_url || item?.url,
        isDiagram: preferDiagram,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeSvgMarkup(rawSvg: string, minLength = 120): string | null {
  if (typeof rawSvg !== 'string') return null;
  const match = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return null;
  const cleaned = match[0]
    .replace(/<script[\s\S]*?(?:<\/script>|$)/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject[\s\S]*?(?:<\/foreignObject>|$)/gi, '')
    .replace(/<foreignObject\b[^>]*\/>/gi, '')
    .replace(/<(?:iframe|object|embed|handler|meta|link)\b[\s\S]*?(?:<\/(?:iframe|object|embed|handler|meta|link)>|\/>|>)/gi, '')
    .replace(/<(?:animate|animateTransform|animateMotion|set)\b[\s\S]*?(?:<\/(?:animate|animateTransform|animateMotion|set)>|\/>)/gi, '')
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/expression\s*\(/gi, 'blocked(')
    .replace(/\son[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /\s(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (full, dQuoted, sQuoted, unquoted) => {
        const val = String(dQuoted ?? sQuoted ?? unquoted ?? '').trim();
        // Allow only internal fragment references (#id) or safe raster base64 data URIs
        if (
          /^#[a-zA-Z0-9_.:-]+$/.test(val) ||
          /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(val)
        ) {
          return full;
        }
        return '';
      }
    );
  if (!/<svg\b/i.test(cleaned) || cleaned.length < minLength) return null;
  return cleaned;
}

async function generateEducationalSvgDiagram(
  query: string,
  caption: string
): Promise<VisualSearchResult | null> {
  try {
    const ai = getGeminiClient();
    const prompt = `Create a clean, crisp educational schematic diagram as pure valid SVG for: "${query}" (${caption}).
Requirements:
- viewBox="0 0 960 540", white background rect (#ffffff), clean modern sans-serif labels (font-family="system-ui, -apple-system, sans-serif").
- Title in top-left (#0f172a, font-size="24", font-weight="700").
- Use clear rounded boxes, simple geometric/vector icons, directional arrows with <marker id="arrow">, and concise high-contrast labels (#0f172a text, #2563eb / #0ea5e9 / #dc2626 / #e2e8f0 shapes).
- Output ONLY raw <svg ...>...</svg> markup with no markdown fences and no scripts.`;

    const res = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });

    const text = res?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const safeSvg = sanitizeSvgMarkup(text);
    if (!safeSvg) return null;

    const base64 = Buffer.from(safeSvg, 'utf-8').toString('base64');
    return {
      imageUrl: `data:image/svg+xml;base64,${base64}`,
      sourceName: 'Ilustrasi Diagram · Maria AI',
      isDiagram: true,
    };
  } catch {
    return null;
  }
}

export async function searchInformationalVisual(
  req: VisualSearchRequest
): Promise<VisualSearchResult> {
  const query = (req.query || req.caption || '').trim().slice(0, 200);
  const preferDiagram = req.type === 'diagram';
  const caption = (req.caption || query).trim().slice(0, 220);
  const sourceUrls = Array.isArray(req.sourceUrls) ? req.sourceUrls.slice(0, 4) : [];

  const cacheKey = `${preferDiagram ? 'diag' : 'photo'}:${query.toLowerCase()}`;
  if (visualCache.has(cacheKey)) {
    return visualCache.get(cacheKey)!;
  }

  let resolved: VisualSearchResult | null = null;

  // 1. Check Wikimedia Commons first for technical/scientific diagrams
  if (preferDiagram) {
    resolved = await searchWikimediaCommons(query, true);
  }

  // 2. Check grounded source pages (if provided) for authentic web images/diagrams
  if (!resolved && sourceUrls.length > 0) {
    resolved = await searchGroundedPageImages(sourceUrls, query, preferDiagram);
  }

  // 3. Search Wikimedia Commons & Wikipedia for factual/informational photos or diagrams
  if (!resolved && !preferDiagram) {
    resolved = await searchWikimediaCommons(query, false);
  }
  if (!resolved) {
    resolved = await searchWikipediaPageImage(query, preferDiagram);
  }

  // 4. Openverse Creative Commons search
  if (!resolved) {
    resolved = await searchOpenverseImage(query, preferDiagram);
  }

  // 5. Crisp SVG educational diagram fallback for technical/flow topics
  if (!resolved && preferDiagram) {
    resolved = await generateEducationalSvgDiagram(query, caption);
  }

  // 6. Final guaranteed visual fallback via free illustration generator
  if (!resolved) {
    try {
      const generated = await generateAiImage({
        prompt: preferDiagram
          ? `Clean white-background educational infographic diagram illustrating ${query}, crisp arrows and labeled blocks`
          : `Clear editorial photograph or visual reference of ${query}`,
        aspectRatio: '16:9',
        engine: 'free',
      });
      resolved = {
        imageUrl: generated.imageUrl,
        sourceName: req.sourceHint?.trim() || 'Ilustrasi · Maria AI',
        isDiagram: preferDiagram,
      };
    } catch {
      resolved = {
        imageUrl: '',
        sourceName: req.sourceHint?.trim() || 'Maria AI',
        isDiagram: preferDiagram,
      };
    }
  }

  if (req.sourceHint && req.sourceHint.trim() && resolved && !resolved.sourceUrl) {
    resolved = { ...resolved, sourceName: req.sourceHint.trim() };
  }

  if (resolved.imageUrl) {
    if (visualCache.size > 200) visualCache.clear();
    visualCache.set(cacheKey, resolved);
  }

  return resolved;
}

export async function fetchProxiedImage(rawUrl: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  const parsed = await assertSafePublicRemoteUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);

  try {
    const res = await fetch(parsed.toString(), {
      redirect: 'manual',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; MariaAI-VisualProxy/1.0; +https://maria-ai.local)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Upstream image status ${res.status}`);
    }

    const contentType = (res.headers.get('content-type') || 'image/jpeg')
      .split(';')[0]
      .trim()
      .toLowerCase();

    const ALLOWED_PROXY_IMAGE_MIMES = new Set([
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/gif',
      'image/avif',
      'image/svg+xml',
    ]);

    if (!ALLOWED_PROXY_IMAGE_MIMES.has(contentType)) {
      throw new Error('Unsupported upstream image type.');
    }

    const arr = await res.arrayBuffer();
    if (arr.byteLength > 10 * 1024 * 1024) {
      throw new Error('Image exceeds 10MB limit.');
    }

    if (contentType === 'image/svg+xml') {
      const sanitizedSvg = sanitizeSvgMarkup(Buffer.from(arr).toString('utf8'), 20);
      if (!sanitizedSvg) {
        throw new Error('Unsafe or invalid SVG image.');
      }
      return {
        buffer: Buffer.from(sanitizedSvg, 'utf8'),
        contentType: 'image/svg+xml; charset=utf-8',
      };
    }

    return {
      buffer: Buffer.from(arr),
      contentType,
    };
  } finally {
    clearTimeout(timer);
  }
}
