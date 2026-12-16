import type { AiMode, Conversation, Message } from '../types/index.ts';
import { isPureLocalTimeDateQuery } from './timeUtils.ts';

export type NetworkQualityMode = 'fast' | 'normal' | 'slow' | 'very-slow' | 'offline';

export type ConnectionUiStatus =
  | 'connected'
  | 'slow'
  | 'reconnecting'
  | 'waiting'
  | 'offline';

export interface BrowserConnectionInfo {
  effectiveType: string;
  saveData: boolean;
  downlink: number;
  rtt: number;
}

export interface NetworkSnapshot {
  mode: NetworkQualityMode;
  online: boolean;
  latencyMs: number | null;
  browserInfo: BrowserConnectionInfo;
  lastCheckedAt: number;
}

export interface AdaptiveProfile {
  mode: NetworkQualityMode;
  maxHistoryTurns: number;
  maxMediaHistoryTurns: number;
  maxHistoryMediaBytes: number;
  allowAutoExtraSearch: boolean;
  heavyEffects: boolean;
  streamRetryDelayMs: number;
}

export interface OfflineOutboxItem {
  id: string;
  userId: string;
  conversationId: string | null;
  localMessageId: string;
  content: string;
  mode: AiMode;
  webSearchEnabled: boolean;
  createdAtMs: number;
}

const CONVS_CACHE_PREFIX = 'maria_cache_convs_v1_';
const MSGS_CACHE_PREFIX = 'maria_cache_msgs_v1_';
const MSGS_CACHE_INDEX_KEY = 'maria_cache_msgs_index_v1';
const OFFLINE_OUTBOX_KEY = 'maria_offline_outbox_v1';
const MAX_CACHED_MESSAGES_PER_CONV = 30;
const MAX_CACHED_CONVS_WITH_MSGS = 12;

export function readBrowserConnection(): BrowserConnectionInfo {
  if (typeof navigator === 'undefined') {
    return { effectiveType: 'unknown', saveData: false, downlink: 0, rtt: 0 };
  }
  const nav = navigator as any;
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  if (!conn) {
    return { effectiveType: 'unknown', saveData: false, downlink: 0, rtt: 0 };
  }
  return {
    effectiveType: typeof conn.effectiveType === 'string' ? conn.effectiveType : 'unknown',
    saveData: Boolean(conn.saveData),
    downlink: typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : 0,
    rtt: typeof conn.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : 0,
  };
}

export async function probeServerLatency(timeoutMs = 4000): Promise<{
  ok: boolean;
  latencyMs: number | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, latencyMs: null };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await fetch('/api/ping', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(end - start));
    return { ok: res.ok, latencyMs };
  } catch {
    return { ok: false, latencyMs: null };
  } finally {
    clearTimeout(timer);
  }
}

export function computeNetworkMode(
  online: boolean,
  latencyMs: number | null,
  browserInfo: BrowserConnectionInfo,
  probeFailed = false
): NetworkQualityMode {
  if (!online) return 'offline';
  if (probeFailed && latencyMs === null && browserInfo.effectiveType === 'unknown') {
    return 'slow';
  }
  if (browserInfo.saveData) {
    return latencyMs !== null && latencyMs > 1800 ? 'very-slow' : 'slow';
  }

  const eff = browserInfo.effectiveType;
  if (eff === 'slow-2g' || eff === '2g') {
    return 'very-slow';
  }
  if (latencyMs !== null) {
    if (latencyMs >= 2000) return 'very-slow';
    if (latencyMs >= 900 || eff === '3g' || (browserInfo.rtt > 450 && browserInfo.rtt > 0)) {
      return 'slow';
    }
    if (latencyMs >= 350 || (browserInfo.downlink > 0 && browserInfo.downlink < 2.5)) {
      return 'normal';
    }
    return 'fast';
  }

  if (eff === '3g' || (browserInfo.downlink > 0 && browserInfo.downlink < 1.2)) {
    return 'slow';
  }
  if (eff === '4g' && (browserInfo.downlink === 0 || browserInfo.downlink >= 3)) {
    return 'fast';
  }
  return 'normal';
}

export function getAdaptiveProfile(mode: NetworkQualityMode): AdaptiveProfile {
  switch (mode) {
    case 'fast':
      return {
        mode,
        maxHistoryTurns: 14,
        maxMediaHistoryTurns: 2,
        maxHistoryMediaBytes: 3 * 1024 * 1024,
        allowAutoExtraSearch: true,
        heavyEffects: true,
        streamRetryDelayMs: 500,
      };
    case 'normal':
      return {
        mode,
        maxHistoryTurns: 10,
        maxMediaHistoryTurns: 1,
        maxHistoryMediaBytes: 1.5 * 1024 * 1024,
        allowAutoExtraSearch: true,
        heavyEffects: true,
        streamRetryDelayMs: 750,
      };
    case 'slow':
      return {
        mode,
        maxHistoryTurns: 6,
        maxMediaHistoryTurns: 0,
        maxHistoryMediaBytes: 0,
        allowAutoExtraSearch: false,
        heavyEffects: false,
        streamRetryDelayMs: 1100,
      };
    case 'very-slow':
      return {
        mode,
        maxHistoryTurns: 4,
        maxMediaHistoryTurns: 0,
        maxHistoryMediaBytes: 0,
        allowAutoExtraSearch: false,
        heavyEffects: false,
        streamRetryDelayMs: 1500,
      };
    case 'offline':
    default:
      return {
        mode: 'offline',
        maxHistoryTurns: 6,
        maxMediaHistoryTurns: 0,
        maxHistoryMediaBytes: 0,
        allowAutoExtraSearch: false,
        heavyEffects: false,
        streamRetryDelayMs: 1500,
      };
  }
}

/**
 * Determines whether a prompt genuinely requires live web grounding (news, weather, live prices, recent facts).
 * Used on slow connections to avoid extra web-search overhead on pure chat, math, or coding prompts.
 */
export function queryNeedsLiveSearch(text: string): boolean {
  const normalized = (text || '').trim().toLowerCase();
  if (!normalized) return false;
  if (isPureLocalTimeDateQuery(normalized)) return false;
  if (/\b(https?:\/\/|cari\s+di\s+google|search\s+web|cek\s+situs)\b/i.test(normalized)) {
    return true;
  }
  return /\b(terbaru|terkini|hari\s+ini|kemarin|besok|sekarang|cuaca|suhu|hujan|kurs|harga\s+(saham|emas|kripto|bitcoin|btc|eth|bbm)|berita|kabar|klasemen|skor|hasil\s+pertandingan|latest|today|weather|news|price\s+of|who\s+is\s+the\s+current)\b/i.test(
    normalized
  );
}

function toSafeMillis(ts: any): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts?.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  return Date.now();
}

function evictOldestMessageCaches(preserveConvId?: string) {
  try {
    const rawIdx = localStorage.getItem(MSGS_CACHE_INDEX_KEY);
    const indexList: string[] = rawIdx ? JSON.parse(rawIdx) : [];
    const remaining: string[] = [];
    for (const id of indexList) {
      if (id !== preserveConvId && remaining.length < indexList.length - 3) {
        localStorage.removeItem(`${MSGS_CACHE_PREFIX}${id}`);
      } else {
        remaining.push(id);
      }
    }
    localStorage.setItem(MSGS_CACHE_INDEX_KEY, JSON.stringify(remaining));
  } catch {}
}

export function cacheConversationsLocally(userId: string, conversations: Conversation[]) {
  if (!userId) return;
  try {
    const compact = conversations.slice(0, 40).map((c) => ({
      id: c.id,
      userId: c.userId,
      title: c.title,
      model: c.model,
      mode: c.mode,
      createdAtMs: toSafeMillis(c.createdAt),
      updatedAtMs: toSafeMillis(c.updatedAt),
    }));
    localStorage.setItem(`${CONVS_CACHE_PREFIX}${userId}`, JSON.stringify(compact));
  } catch {}
}

export function loadCachedConversations(userId: string): Conversation[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${CONVS_CACHE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((c: any) => ({
      id: String(c.id || ''),
      userId: String(c.userId || userId),
      title: String(c.title || 'Percakapan'),
      model: String(c.model || 'gemini-4-hydrogen'),
      mode: (c.mode || 'search') as AiMode,
      createdAt: new Date(typeof c.createdAtMs === 'number' ? c.createdAtMs : Date.now()),
      updatedAt: new Date(typeof c.updatedAtMs === 'number' ? c.updatedAtMs : Date.now()),
    }));
  } catch {
    return [];
  }
}

export function cacheMessagesLocally(convId: string, messages: Message[]) {
  if (!convId || !Array.isArray(messages)) return;
  try {
    const recent = messages
      .filter((m) => !m.isStreaming)
      .slice(-MAX_CACHED_MESSAGES_PER_CONV)
      .map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        userId: m.userId,
        role: m.role,
        content: (m.content || '').slice(0, 12000),
        model: m.model,
        mode: m.mode,
        groundingLinks: Array.isArray(m.groundingLinks) ? m.groundingLinks.slice(0, 8) : undefined,
        thinkingProcess: m.thinkingProcess ? m.thinkingProcess.slice(0, 1500) : undefined,
        launchAction: m.launchAction,
        isIncomplete: m.isIncomplete || undefined,
        isQueuedOffline: m.isQueuedOffline || undefined,
        attachments: m.attachments?.map((a) => ({
          id: a.id,
          name: a.name,
          size: a.size,
          mimeType: a.mimeType,
          type: a.type,
          previewUrl: a.previewUrl && a.previewUrl.length < 2048 ? a.previewUrl : '',
          base64Data: '',
          fileUri: a.fileUri,
          duration: a.duration,
        })),
        createdAtMs: toSafeMillis(m.createdAt),
      }));

    try {
      localStorage.setItem(`${MSGS_CACHE_PREFIX}${convId}`, JSON.stringify(recent));
    } catch {
      evictOldestMessageCaches(convId);
      try {
        localStorage.setItem(`${MSGS_CACHE_PREFIX}${convId}`, JSON.stringify(recent.slice(-15)));
      } catch {}
    }

    const rawIdx = localStorage.getItem(MSGS_CACHE_INDEX_KEY);
    const prevIdx: string[] = rawIdx ? JSON.parse(rawIdx) : [];
    const nextIdx = [convId, ...prevIdx.filter((id) => id !== convId)];
    if (nextIdx.length > MAX_CACHED_CONVS_WITH_MSGS) {
      const evicted = nextIdx.splice(MAX_CACHED_CONVS_WITH_MSGS);
      for (const oldId of evicted) {
        localStorage.removeItem(`${MSGS_CACHE_PREFIX}${oldId}`);
      }
    }
    localStorage.setItem(MSGS_CACHE_INDEX_KEY, JSON.stringify(nextIdx));
  } catch {}
}

export function loadCachedMessages(convId: string): Message[] {
  if (!convId) return [];
  try {
    const raw = localStorage.getItem(`${MSGS_CACHE_PREFIX}${convId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m: any) => ({
      id: String(m.id || ''),
      conversationId: String(m.conversationId || convId),
      userId: String(m.userId || 'guest'),
      role: (m.role || 'user') as 'user' | 'model' | 'system',
      content: String(m.content || ''),
      model: m.model,
      mode: m.mode,
      groundingLinks: m.groundingLinks,
      thinkingProcess: m.thinkingProcess,
      launchAction: m.launchAction,
      isIncomplete: Boolean(m.isIncomplete),
      isQueuedOffline: Boolean(m.isQueuedOffline),
      attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
      createdAt: new Date(typeof m.createdAtMs === 'number' ? m.createdAtMs : Date.now()),
    }));
  } catch {
    return [];
  }
}

export function removeCachedConversation(userId: string, convId: string) {
  if (!convId) return;
  try {
    localStorage.removeItem(`${MSGS_CACHE_PREFIX}${convId}`);
    const rawIdx = localStorage.getItem(MSGS_CACHE_INDEX_KEY);
    if (rawIdx) {
      const parsedIdx: string[] = JSON.parse(rawIdx);
      if (Array.isArray(parsedIdx)) {
        localStorage.setItem(
          MSGS_CACHE_INDEX_KEY,
          JSON.stringify(parsedIdx.filter((id) => id !== convId))
        );
      }
    }
    if (userId) {
      const rawConvs = localStorage.getItem(`${CONVS_CACHE_PREFIX}${userId}`);
      if (rawConvs) {
        const parsedConvs = JSON.parse(rawConvs);
        if (Array.isArray(parsedConvs)) {
          localStorage.setItem(
            `${CONVS_CACHE_PREFIX}${userId}`,
            JSON.stringify(parsedConvs.filter((c: any) => c?.id !== convId))
          );
        }
      }
    }
  } catch {}
}

export function loadOfflineOutbox(userId?: string): OfflineOutboxItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (!userId) return parsed;
    return parsed.filter((item: OfflineOutboxItem) => item.userId === userId);
  } catch {
    return [];
  }
}

export function enqueueOfflineOutboxItem(item: OfflineOutboxItem): OfflineOutboxItem[] {
  try {
    const all = loadOfflineOutbox();
    const updated = [...all, item].slice(-20);
    localStorage.setItem(OFFLINE_OUTBOX_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [item];
  }
}

export function removeOfflineOutboxItem(id: string): OfflineOutboxItem[] {
  try {
    const all = loadOfflineOutbox();
    const updated = all.filter((item) => item.id !== id);
    localStorage.setItem(OFFLINE_OUTBOX_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}
