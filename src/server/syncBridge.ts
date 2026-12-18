import fs from 'fs';
import path from 'path';
import type { Server } from 'http';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { cyberDefense, safeHashId, safeLog, verifyFirebaseIdTokenString } from './security/index.ts';

export const DEFAULT_PROJECT_ID = 'gen-lang-client-0860887544';
export const DEFAULT_WEB_DATABASE_ID = 'ai-studio-a423a3c8-ecfe-4009-8c4d-fb5b0fa54d32';
export const DEFAULT_ANDROID_DATABASE_ID = 'ai-studio-android-mariaai-5c4c337e-e796-4170-8cb7-67fea85216dc';
export const DEFAULT_RTDB_URL =
  'https://gen-lang-client-0860887544-default-rtdb.asia-southeast1.firebasedatabase.app';

export function resolveSharedDatabaseIds() {
  const candidatePaths = [path.resolve(process.cwd(), 'firebase-applet-config.json')];
  try {
    candidatePaths.unshift(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../firebase-applet-config.json')
    );
  } catch {}

  let webCfg: Record<string, any> = {};
  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        webCfg = JSON.parse(fs.readFileSync(p, 'utf8'));
        break;
      }
    } catch {}
  }

  return {
    projectId: String(webCfg.projectId || DEFAULT_PROJECT_ID),
    webDatabaseId: String(webCfg.firestoreDatabaseId || DEFAULT_WEB_DATABASE_ID),
    androidDatabaseId: String(process.env.ANDROID_FIRESTORE_DATABASE_ID || DEFAULT_ANDROID_DATABASE_ID),
    databaseURL: String(process.env.FIREBASE_DATABASE_URL || webCfg.databaseURL || DEFAULT_RTDB_URL).replace(/\/+$/, ''),
  };
}

export async function publishRtdbSyncPulseRest(
  databaseUrl: string,
  idToken: string,
  uid: string,
  event: { source: string; direction?: string; scopes: string[]; conversationId?: string }
): Promise<void> {
  const cleanUrl = String(databaseUrl || '').trim().replace(/\/+$/, '');
  if (!cleanUrl || !cleanUrl.startsWith('https://') || !idToken || !uid) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const endpoint = `${cleanUrl}/maria_sync/${encodeURIComponent(uid)}/pulse.json?auth=${encodeURIComponent(idToken)}`;
    await fetch(endpoint, {
      method: 'PUT',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: event.source,
        direction: event.direction || 'sync',
        scopes: event.scopes.slice(0, 10),
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        updatedAt: Date.now(),
      }),
    }).catch(() => {});
  } catch {
    // Non-fatal if RTDB rules restrict server writes
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// REAL-TIME SYNC WEBSOCKET RELAY (/api/sync-ws) — Scoped strictly per UID
// ============================================================================
interface SyncWsClient {
  ws: WebSocket;
  uid: string;
  platform: 'web' | 'android' | 'unknown';
}

const syncSocketsByUid = new Map<string, Set<SyncWsClient>>();

export function broadcastSyncEvent(
  uid: string,
  event: {
    source: string;
    direction?: string;
    scopes: string[];
    summary?: Record<string, number>;
    timestamp?: string;
  }
) {
  const set = syncSocketsByUid.get(uid);
  if (!set || set.size === 0) return;

  const payload = JSON.stringify({
    type: 'sync_event',
    ...event,
    timestamp: event.timestamp || new Date().toISOString(),
  });

  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(payload);
      } catch {
        // Ignore transient write errors
      }
    }
  }
}

export function attachSyncWebSocketServer(httpServer: Server) {
  const wss = new WebSocketServer({ noServer: true });
  const { webDatabaseId, androidDatabaseId } = resolveSharedDatabaseIds();

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/api/sync-ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      // Ignore unrelated upgrade URLs
    }
  });

  wss.on('connection', (ws: WebSocket, request: any) => {
    const fwd = request?.headers?.['x-forwarded-for'];
    const rawIp =
      typeof fwd === 'string' && fwd.trim()
        ? fwd.split(',')[0].trim()
        : request?.socket?.remoteAddress || 'unknown';
    const qCheck = cyberDefense.isQuarantined(rawIp);
    if (qCheck.quarantined) {
      try {
        ws.send(
          JSON.stringify({
            type: 'error',
            error: `Koneksi sync ditangguhkan sementara (${qCheck.retryAfterSec} detik).`,
          })
        );
        ws.close(4003, 'Quarantined');
      } catch {}
      return;
    }

    let registered: SyncWsClient | null = null;
    let authTimeout: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (!registered) {
        try {
          ws.close(4001, 'Auth timeout');
        } catch {}
      }
    }, 8000);

    const detach = () => {
      if (authTimeout) {
        clearTimeout(authTimeout);
        authTimeout = null;
      }
      if (registered) {
        const set = syncSocketsByUid.get(registered.uid);
        if (set) {
          set.delete(registered);
          if (set.size === 0) syncSocketsByUid.delete(registered.uid);
        }
        registered = null;
      }
    };

    ws.on('message', async (raw) => {
      const rawStr = raw.toString();
      let msg: any;
      try {
        msg = JSON.parse(rawStr);
      } catch {
        return;
      }

      const wsCheck = cyberDefense.inspectWsMessage({
        ip: rawIp,
        actorKey: registered ? `u:${safeHashId(registered.uid)}` : `g:${safeHashId(rawIp)}`,
        rawText: rawStr,
        payloadObj: msg,
        isConversational: false,
      });
      if (wsCheck.blocked) {
        try {
          ws.send(JSON.stringify({ type: 'error', error: wsCheck.reason || 'Koneksi diblokir.' }));
          ws.close(4003, 'Blocked');
        } catch {}
        return;
      }

      if (msg?.type === 'auth' && typeof msg.authToken === 'string') {
        try {
          const verified = await verifyFirebaseIdTokenString(msg.authToken);
          if (authTimeout) {
            clearTimeout(authTimeout);
            authTimeout = null;
          }
          const platform =
            msg.platform === 'android' || msg.platform === 'web' ? msg.platform : 'unknown';
          registered = { ws, uid: verified.uid, platform };
          let set = syncSocketsByUid.get(verified.uid);
          if (!set) {
            set = new Set();
            syncSocketsByUid.set(verified.uid, set);
          }
          set.add(registered);

          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'sync_ready',
                uid: verified.uid,
                platform,
                webDatabaseId,
                androidDatabaseId,
              })
            );
          }
        } catch {
          cyberDefense.recordIncident({
            ip: rawIp,
            category: 'auth_bruteforce',
            severity: 14,
            blocked: true,
            path: '/api/sync-ws',
            evidenceToken: 'ws_sync_bad_token',
          });
          try {
            ws.send(JSON.stringify({ type: 'error', error: 'Token autentikasi sync tidak valid.' }));
            ws.close(4003, 'Unauthorized');
          } catch {}
        }
        return;
      }

      if (!registered) return;

      if (msg?.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        }
        return;
      }

      if (msg?.type === 'notify_sync') {
        const scopes = Array.isArray(msg.scopes)
          ? msg.scopes.filter((s: unknown) => typeof s === 'string').slice(0, 10)
          : ['conversations', 'settings'];
        const payload = JSON.stringify({
          type: 'sync_event',
          source: registered.platform,
          scopes,
          timestamp: new Date().toISOString(),
        });
        const peers = syncSocketsByUid.get(registered.uid);
        if (peers) {
          for (const peer of peers) {
            if (peer.ws !== ws && peer.ws.readyState === WebSocket.OPEN) {
              try {
                peer.ws.send(payload);
              } catch {}
            }
          }
        }
      }
    });

    ws.on('close', detach);
    ws.on('error', detach);
  });
}

// ============================================================================
// FIRESTORE REST BRIDGE (Caller Firebase ID Token -> Enforces firestore.rules)
// ============================================================================
function firestoreBaseUrl(projectId: string, databaseId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;
}

function encodeDocPath(segments: string[]): string {
  return segments.map((s) => encodeURIComponent(s)).join('/');
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const vals = val.arrayValue?.values;
    return Array.isArray(vals) ? vals.map(fromFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function toFirestoreValue(val: any): any {
  if (val === null) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item)).filter((v) => v !== undefined),
      },
    };
  }
  if (typeof val === 'object' && val !== undefined) {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      const encoded = toFirestoreValue(v);
      if (encoded !== undefined) fields[k] = encoded;
    }
    return { mapValue: { fields } };
  }
  return undefined;
}

function fromFirestoreDoc(doc: any): Record<string, any> {
  const fields = doc?.fields || {};
  const obj: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    obj[k] = fromFirestoreValue(v);
  }
  if (!obj.id && typeof doc?.name === 'string') {
    const parts = doc.name.split('/');
    obj.id = parts[parts.length - 1];
  }
  return obj;
}

function toIsoMillis(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

async function firestoreFetch(
  url: string,
  idToken: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: any; errorText?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json,
        errorText: json?.error?.message || text.slice(0, 220),
      };
    }
    return { ok: true, status: res.status, data: json };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorText: err?.message || 'Firestore request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getDocRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  segments: string[]
): Promise<{ exists: boolean; data: Record<string, any> | null; error?: string }> {
  const url = `${firestoreBaseUrl(projectId, databaseId)}/${encodeDocPath(segments)}`;
  const res = await firestoreFetch(url, idToken, { method: 'GET' });
  if (res.status === 404) return { exists: false, data: null };
  if (!res.ok) return { exists: false, data: null, error: res.errorText || `HTTP ${res.status}` };
  return { exists: true, data: fromFirestoreDoc(res.data) };
}

async function listCollectionRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  parentSegments: string[],
  collectionId: string,
  pageSize: number = 100,
  maxTotal: number = 500
): Promise<{ items: Record<string, any>[]; error?: string }> {
  const base = firestoreBaseUrl(projectId, databaseId);
  const parentPath = parentSegments.length > 0 ? `/${encodeDocPath(parentSegments)}` : '';
  const safePageSize = Math.min(100, Math.max(1, pageSize));
  const items: Record<string, any>[] = [];
  let pageToken = '';

  for (let page = 0; page < 10 && items.length < maxTotal; page++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `${base}${parentPath}/${encodeURIComponent(collectionId)}?pageSize=${safePageSize}${tokenParam}`;
    const res = await firestoreFetch(url, idToken, { method: 'GET' });
    if (res.status === 404) return { items };
    if (!res.ok) return { items, error: res.errorText || `HTTP ${res.status}` };
    const docs = Array.isArray(res.data?.documents) ? res.data.documents : [];
    for (const d of docs) {
      items.push(fromFirestoreDoc(d));
      if (items.length >= maxTotal) break;
    }
    pageToken = typeof res.data?.nextPageToken === 'string' ? res.data.nextPageToken : '';
    if (!pageToken) break;
  }

  return { items };
}

async function queryUserConversationsRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  limitCount: number = 40
): Promise<{ items: Record<string, any>[]; error?: string }> {
  const base = firestoreBaseUrl(projectId, databaseId);
  const url = `${base}:runQuery`;
  const safeLimit = Math.min(50, Math.max(1, limitCount));

  const runOrdered = async (withOrder: boolean) => {
    const structuredQuery: Record<string, any> = {
      from: [{ collectionId: 'conversations' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'userId' },
          op: 'EQUAL',
          value: { stringValue: uid },
        },
      },
      limit: safeLimit,
    };
    if (withOrder) {
      structuredQuery.orderBy = [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }];
    }
    return firestoreFetch(url, idToken, {
      method: 'POST',
      body: JSON.stringify({ structuredQuery }),
    });
  };

  let res = await runOrdered(true);
  if (!res.ok && res.errorText && /index|FAILED_PRECONDITION/i.test(res.errorText)) {
    res = await runOrdered(false);
  }
  if (!res.ok) return { items: [], error: res.errorText || `HTTP ${res.status}` };
  const rows = Array.isArray(res.data) ? res.data : [];
  const items = rows
    .map((r: any) => (r?.document ? fromFirestoreDoc(r.document) : null))
    .filter(Boolean) as Record<string, any>[];
  items.sort(
    (a, b) =>
      Math.max(toIsoMillis(b.updatedAt), toIsoMillis(b.createdAt)) -
      Math.max(toIsoMillis(a.updatedAt), toIsoMillis(a.createdAt))
  );
  return { items: items.slice(0, safeLimit) };
}

async function queryUserLibraryRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  limitCount: number = 50
): Promise<{ items: Record<string, any>[]; error?: string }> {
  const base = firestoreBaseUrl(projectId, databaseId);
  const safeLimit = Math.min(100, Math.max(1, limitCount));
  const url = `${base}/users/${encodeURIComponent(uid)}:runQuery`;
  const res = await firestoreFetch(url, idToken, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'library', allDescendants: false }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: safeLimit,
      },
    }),
  });
  if (!res.ok) {
    if (res.status === 404) return { items: [] };
    if (res.errorText && /index|FAILED_PRECONDITION/i.test(res.errorText)) {
      return listCollectionRest(projectId, databaseId, idToken, ['users', uid], 'library', safeLimit, safeLimit);
    }
    return listCollectionRest(projectId, databaseId, idToken, ['users', uid], 'library', safeLimit, safeLimit);
  }
  const rows = Array.isArray(res.data) ? res.data : [];
  const items = rows
    .map((r: any) => (r?.document ? fromFirestoreDoc(r.document) : null))
    .filter(Boolean) as Record<string, any>[];
  items.sort((a, b) =>
    String(b.updatedAtIso || b.updatedAt || b.createdAtIso || '').localeCompare(
      String(a.updatedAtIso || a.updatedAt || a.createdAtIso || '')
    )
  );
  return { items: items.slice(0, safeLimit) };
}

async function queryConvMessagesRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  convId: string,
  limitCount: number = 50
): Promise<{ items: Record<string, any>[]; error?: string }> {
  const base = firestoreBaseUrl(projectId, databaseId);
  const safeLimit = Math.min(200, Math.max(1, limitCount));
  const url = `${base}/conversations/${encodeURIComponent(convId)}:runQuery`;
  const res = await firestoreFetch(url, idToken, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'messages', allDescendants: false }],
        orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
        limit: safeLimit,
      },
    }),
  });
  if (!res.ok) {
    if (res.status === 404) return { items: [] };
    return listCollectionRest(
      projectId,
      databaseId,
      idToken,
      ['conversations', convId],
      'messages',
      Math.min(100, safeLimit),
      safeLimit
    );
  }
  const rows = Array.isArray(res.data) ? res.data : [];
  const items = rows
    .map((r: any) => (r?.document ? fromFirestoreDoc(r.document) : null))
    .filter(Boolean) as Record<string, any>[];
  items.sort(
    (a, b) =>
      Math.max(toIsoMillis(a.createdAtIso), toIsoMillis(a.createdAt), toIsoMillis(a.timestamp)) -
      Math.max(toIsoMillis(b.createdAtIso), toIsoMillis(b.createdAt), toIsoMillis(b.timestamp))
  );
  return { items: items.slice(-safeLimit) };
}

interface ServerWriteOptions {
  mode: 'create' | 'update';
  updateFieldMask?: string[];
  setCreatedAt?: boolean;
  setUpdatedAt?: boolean;
  setEditedAt?: boolean;
  setArchivedAt?: boolean;
}

function buildServerWriteOp(
  projectId: string,
  databaseId: string,
  segments: string[],
  fields: Record<string, any>,
  options: ServerWriteOptions
): Record<string, any> {
  const fullDocName = `projects/${projectId}/databases/${databaseId}/documents/${segments.join('/')}`;
  const encodedFields: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    const tv = toFirestoreValue(v);
    if (tv !== undefined) encodedFields[k] = tv;
  }

  const updateTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }> = [];
  if (options.setCreatedAt) {
    updateTransforms.push({ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' });
  }
  if (options.setUpdatedAt) {
    updateTransforms.push({ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' });
  }
  if (options.setEditedAt) {
    updateTransforms.push({ fieldPath: 'editedAt', setToServerValue: 'REQUEST_TIME' });
  }
  if (options.setArchivedAt) {
    updateTransforms.push({ fieldPath: 'archivedAt', setToServerValue: 'REQUEST_TIME' });
  }

  const writeOp: Record<string, any> = {
    update: {
      name: fullDocName,
      fields: encodedFields,
    },
    currentDocument: { exists: options.mode === 'update' },
  };
  if (options.mode === 'update' && Array.isArray(options.updateFieldMask) && options.updateFieldMask.length > 0) {
    writeOp.updateMask = { fieldPaths: options.updateFieldMask };
  }
  if (updateTransforms.length > 0) {
    writeOp.updateTransforms = updateTransforms;
  }
  return writeOp;
}

async function commitWritesBatchRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  writeOps: Record<string, any>[],
  chunkSize: number = 150
): Promise<{ succeeded: number; errors: string[] }> {
  if (writeOps.length === 0) return { succeeded: 0, errors: [] };
  const commitUrl = `${firestoreBaseUrl(projectId, databaseId)}:commit`;
  const safeChunkSize = Math.min(300, Math.max(1, chunkSize));
  let succeeded = 0;
  const errors: string[] = [];

  for (let i = 0; i < writeOps.length; i += safeChunkSize) {
    const chunk = writeOps.slice(i, i + safeChunkSize);
    const res = await firestoreFetch(commitUrl, idToken, {
      method: 'POST',
      body: JSON.stringify({ writes: chunk }),
    });
    if (res.ok) {
      succeeded += chunk.length;
    } else if (chunk.length === 1) {
      errors.push(res.errorText || `HTTP ${res.status}`);
    } else {
      // Isolate any single conflicting write so valid operations in the batch still commit
      for (const singleOp of chunk) {
        const singleRes = await firestoreFetch(commitUrl, idToken, {
          method: 'POST',
          body: JSON.stringify({ writes: [singleOp] }),
        });
        if (singleRes.ok) {
          succeeded++;
        } else {
          errors.push(singleRes.errorText || `HTTP ${singleRes.status}`);
        }
      }
    }
  }
  return { succeeded, errors };
}

async function upsertDocWithServerTimeRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  segments: string[],
  fields: Record<string, any>,
  options: ServerWriteOptions
): Promise<{ ok: boolean; error?: string }> {
  const writeOp = buildServerWriteOp(projectId, databaseId, segments, fields, options);
  const commitUrl = `${firestoreBaseUrl(projectId, databaseId)}:commit`;
  const res = await firestoreFetch(commitUrl, idToken, {
    method: 'POST',
    body: JSON.stringify({ writes: [writeOp] }),
  });

  if (!res.ok) {
    return { ok: false, error: res.errorText || `HTTP ${res.status}` };
  }
  return { ok: true };
}

async function deleteDocsBatchRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  segmentsList: string[][]
): Promise<number> {
  if (segmentsList.length === 0) return 0;
  const commitUrl = `${firestoreBaseUrl(projectId, databaseId)}:commit`;
  let deleted = 0;

  for (let i = 0; i < segmentsList.length; i += 300) {
    const chunk = segmentsList.slice(i, i + 300);
    const writes = chunk.map((segments) => ({
      delete: `projects/${projectId}/databases/${databaseId}/documents/${segments.join('/')}`,
    }));
    const res = await firestoreFetch(commitUrl, idToken, {
      method: 'POST',
      body: JSON.stringify({ writes }),
    });
    if (res.ok) {
      deleted += chunk.length;
    }
  }
  return deleted;
}

export interface SyncTombstones {
  deletedConversations: Record<string, number>;
  deletedMessages: Record<string, number>;
  deletedLibrary: Record<string, number>;
}

function emptyTombstones(): SyncTombstones {
  return {
    deletedConversations: {},
    deletedMessages: {},
    deletedLibrary: {},
  };
}

function pruneTombstoneMap(map: Record<string, number>, maxEntries: number): Record<string, number> {
  const entries = Object.entries(map).filter(
    ([k, v]) => k.length > 0 && k.length <= 260 && typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  if (entries.length <= maxEntries) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, maxEntries));
}

function normalizeTombstones(raw: Record<string, any> | null | undefined): SyncTombstones {
  if (!raw || typeof raw !== 'object') return emptyTombstones();
  const toNumMap = (src: any, max: number): Record<string, number> => {
    if (!src || typeof src !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(src)) {
      const num = Number(v);
      if (k && Number.isFinite(num) && num > 0) out[k] = num;
    }
    return pruneTombstoneMap(out, max);
  };
  return {
    deletedConversations: toNumMap(raw.deletedConversations, 280),
    deletedMessages: toNumMap(raw.deletedMessages, 550),
    deletedLibrary: toNumMap(raw.deletedLibrary, 280),
  };
}

function mergeTombstones(a: SyncTombstones, b: SyncTombstones): SyncTombstones {
  const mergeMaps = (m1: Record<string, number>, m2: Record<string, number>, max: number) => {
    const out: Record<string, number> = { ...m1 };
    for (const [k, v] of Object.entries(m2)) {
      if (!out[k] || v > out[k]) out[k] = v;
    }
    return pruneTombstoneMap(out, max);
  };
  return {
    deletedConversations: mergeMaps(a.deletedConversations, b.deletedConversations, 280),
    deletedMessages: mergeMaps(a.deletedMessages, b.deletedMessages, 550),
    deletedLibrary: mergeMaps(a.deletedLibrary, b.deletedLibrary, 280),
  };
}

async function readTombstonesRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string
): Promise<{ exists: boolean; tombstones: SyncTombstones }> {
  const res = await getDocRest(projectId, databaseId, idToken, ['users', uid, 'sync', 'tombstones']);
  return {
    exists: res.exists,
    tombstones: normalizeTombstones(res.data),
  };
}

async function writeTombstonesRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  tombstones: SyncTombstones,
  exists: boolean
): Promise<boolean> {
  const payload = {
    id: 'tombstones',
    userId: uid,
    deletedConversations: pruneTombstoneMap(tombstones.deletedConversations, 280),
    deletedMessages: pruneTombstoneMap(tombstones.deletedMessages, 550),
    deletedLibrary: pruneTombstoneMap(tombstones.deletedLibrary, 280),
  };
  const res = await upsertDocWithServerTimeRest(
    projectId,
    databaseId,
    idToken,
    ['users', uid, 'sync', 'tombstones'],
    payload,
    exists
      ? {
          mode: 'update',
          updateFieldMask: ['deletedConversations', 'deletedMessages', 'deletedLibrary', 'updatedAt'],
          setUpdatedAt: true,
        }
      : { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
  );
  return res.ok;
}

export interface DatabaseSyncSnapshot {
  databaseId: string;
  reachable: boolean;
  warnings: string[];
  profile: Record<string, any> | null;
  settings: Record<string, any> | null;
  conversations: Record<string, any>[];
  messagesByConversation: Record<string, Record<string, any>[]>;
  library: Record<string, any>[];
}

export async function pullDatabaseSnapshot(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  options?: { limit?: number; includeMessages?: boolean; conversationId?: string }
): Promise<DatabaseSyncSnapshot> {
  const limitCount = Math.min(40, Math.max(1, options?.limit ?? 20));
  const includeMessages = options?.includeMessages !== false;
  const targetConvId = options?.conversationId ? sanitizeFirestoreDocId(options.conversationId) : '';
  const warnings: string[] = [];

  if (targetConvId) {
    const convDocRes = await getDocRest(projectId, databaseId, idToken, ['conversations', targetConvId]);
    if (convDocRes.error) warnings.push(`conversation(${targetConvId}): ${convDocRes.error}`);
    const conversations = convDocRes.exists && convDocRes.data ? [convDocRes.data] : [];
    const messagesByConversation: Record<string, Record<string, any>[]> = {};

    if (includeMessages && convDocRes.exists) {
      const msgRes = await queryConvMessagesRest(projectId, databaseId, idToken, targetConvId, 200);
      if (msgRes.error) {
        warnings.push(`messages(${targetConvId}): ${msgRes.error}`);
      } else {
        messagesByConversation[targetConvId] = msgRes.items;
      }
    }

    const reachable =
      warnings.length === 0 ||
      convDocRes.exists ||
      !warnings.some((w) => w.includes('PERMISSION_DENIED') || w.includes('NOT_FOUND'));

    return {
      databaseId,
      reachable,
      warnings,
      profile: null,
      settings: null,
      conversations,
      messagesByConversation,
      library: [],
    };
  }

  const [profileRes, settingsRes, convRes, libRes] = await Promise.all([
    getDocRest(projectId, databaseId, idToken, ['users', uid]),
    getDocRest(projectId, databaseId, idToken, ['users', uid, 'sync', 'settings']),
    queryUserConversationsRest(projectId, databaseId, idToken, uid, limitCount),
    queryUserLibraryRest(projectId, databaseId, idToken, uid, 50),
  ]);

  if (profileRes.error) warnings.push(`profile(${databaseId}): ${profileRes.error}`);
  if (settingsRes.error) warnings.push(`settings(${databaseId}): ${settingsRes.error}`);
  if (convRes.error) warnings.push(`conversations(${databaseId}): ${convRes.error}`);
  if (libRes.error) warnings.push(`library(${databaseId}): ${libRes.error}`);

  const messagesByConversation: Record<string, Record<string, any>[]> = {};
  if (includeMessages && convRes.items.length > 0) {
    const activeConvsToPull = convRes.items.filter((c) => c.archived !== true).slice(0, 15);
    await Promise.all(
      activeConvsToPull.map(async (conv) => {
        const msgRes = await queryConvMessagesRest(projectId, databaseId, idToken, conv.id, 50);
        if (msgRes.error) {
          warnings.push(`messages(${conv.id}): ${msgRes.error}`);
          return;
        }
        messagesByConversation[conv.id] = msgRes.items;
      })
    );
  }

  const reachable =
    warnings.length === 0 ||
    profileRes.exists ||
    settingsRes.exists ||
    convRes.items.length > 0 ||
    libRes.items.length > 0 ||
    !warnings.some((w) => w.includes('PERMISSION_DENIED') || w.includes('NOT_FOUND'));

  return {
    databaseId,
    reachable,
    warnings,
    profile: profileRes.data,
    settings: settingsRes.data,
    conversations: convRes.items,
    messagesByConversation,
    library: libRes.items,
  };
}

export interface SyncPushPayload {
  source: 'web' | 'android' | 'backend';
  profile?: Record<string, any> | null;
  settings?: Record<string, any> | null;
  conversations?: Record<string, any>[];
  messages?: Record<string, any>[];
  library?: Record<string, any>[];
}

export interface SyncWriteSummary {
  profileUpdated: boolean;
  settingsUpdated: boolean;
  conversationsWritten: number;
  messagesWritten: number;
  libraryWritten: number;
  warnings: string[];
}

function sanitizeFirestoreDocId(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return /^[a-zA-Z0-9_-]{1,128}$/.test(cleaned) ? cleaned : '';
}

function normalizeMessageRole(rawRole: unknown): 'user' | 'model' | 'system' {
  const r = String(rawRole || '').trim().toLowerCase();
  if (r === 'model' || r === 'assistant' || r === 'ai' || r === 'maria') return 'model';
  if (r === 'system') return 'system';
  return 'user';
}

function inferAttachmentType(
  rawType: unknown,
  mimeType: string,
  name: string,
  previewOrUrl: string
): 'image' | 'video' | 'audio' | 'file' {
  if (rawType === 'image' || rawType === 'video' || rawType === 'audio' || rawType === 'file') {
    return rawType;
  }
  const m = mimeType.toLowerCase();
  const n = name.toLowerCase();
  const p = previewOrUrl.toLowerCase();
  if (m.startsWith('image/') || p.startsWith('data:image/') || /\.(png|jpe?g|gif|webp|bmp|avif)(\?|$)/i.test(n)) {
    return 'image';
  }
  if (m.startsWith('video/') || p.startsWith('data:video/') || /\.(mp4|webm|mov|m4v|mkv|avi)(\?|$)/i.test(n)) {
    return 'video';
  }
  if (m.startsWith('audio/') || p.startsWith('data:audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?|$)/i.test(n)) {
    return 'audio';
  }
  return 'file';
}

function normalizeMessageMediaForFirestore(
  msg: Record<string, any>,
  msgId: string
): {
  attachments?: Record<string, any>[];
  imageUri?: string;
  videoUri?: string;
  audioUri?: string;
  groundingLinks?: Record<string, any>[];
} {
  const rawList: any[] = [];
  if (Array.isArray(msg.attachments)) rawList.push(...msg.attachments);
  if (Array.isArray(msg.files)) rawList.push(...msg.files);
  if (Array.isArray(msg.images)) {
    for (const item of msg.images) {
      rawList.push(typeof item === 'string' ? { type: 'image', previewUrl: item, originalUrl: item } : { type: 'image', ...item });
    }
  }
  if (Array.isArray(msg.videos)) {
    for (const item of msg.videos) {
      rawList.push(typeof item === 'string' ? { type: 'video', previewUrl: item, originalUrl: item } : { type: 'video', ...item });
    }
  }
  if (typeof msg.image === 'string' && msg.image && msg.image !== msg.imageUri) {
    rawList.push({ type: 'image', previewUrl: msg.image, originalUrl: msg.image, name: 'Gambar.jpg' });
  }
  if (typeof msg.video === 'string' && msg.video && msg.video !== msg.videoUri) {
    rawList.push({ type: 'video', previewUrl: msg.video, originalUrl: msg.video, name: 'Video.mp4' });
  }

  let safeImageUri: string | undefined;
  if (typeof msg.imageUri === 'string' && msg.imageUri.trim()) {
    const trimmedImg = msg.imageUri.trim();
    if (trimmedImg.length <= 5000) {
      safeImageUri = trimmedImg;
    } else {
      rawList.unshift({
        id: `img_${msgId}`,
        name: trimmedImg.startsWith('data:image/gif') ? 'Animasi.gif' : 'Gambar.jpg',
        mimeType: trimmedImg.startsWith('data:image/gif') ? 'image/gif' : 'image/jpeg',
        type: 'image',
        previewUrl: trimmedImg,
        isGif: trimmedImg.startsWith('data:image/gif'),
      });
    }
  }

  let safeVideoUri: string | undefined;
  if (typeof msg.videoUri === 'string' && msg.videoUri.trim()) {
    const trimmedVid = msg.videoUri.trim();
    if (trimmedVid.length <= 5000) {
      safeVideoUri = trimmedVid;
    }
    const alreadyHasVideo = rawList.some((r) => r?.type === 'video' || String(r?.mimeType || '').startsWith('video/'));
    if (!alreadyHasVideo) {
      rawList.push({
        id: `vid_${msgId}`,
        name: 'Video.mp4',
        mimeType: 'video/mp4',
        type: 'video',
        ...(trimmedVid.startsWith('http') ? { originalUrl: trimmedVid } : {}),
        previewUrl: trimmedVid,
      });
    }
  }

  let safeAudioUri: string | undefined;
  const rawAudio = typeof msg.audioUri === 'string' ? msg.audioUri.trim() : typeof msg.audio === 'string' ? msg.audio.trim() : '';
  if (rawAudio && rawAudio.length <= 50000) {
    safeAudioUri = rawAudio;
  } else if (rawAudio) {
    rawList.push({
      id: `aud_${msgId}`,
      name: 'Audio.webm',
      mimeType: 'audio/webm',
      type: 'audio',
      previewUrl: rawAudio,
    });
  }

  // Keep total serialized attachment payload well under Firestore's 1 MiB document limit
  let remainingPreviewBudget = 680000;
  const seenKeys = new Set<string>();
  const normalizedAttachments: Record<string, any>[] = [];

  for (let i = 0; i < rawList.length && normalizedAttachments.length < 10; i++) {
    const a = rawList[i];
    if (!a || typeof a !== 'object') continue;

    const candidateUrl =
      (typeof a.originalUrl === 'string' && a.originalUrl.trim()) ||
      (typeof a.url === 'string' && a.url.trim()) ||
      (typeof a.downloadUrl === 'string' && a.downloadUrl.trim()) ||
      '';
    const candidateFileUri = typeof a.fileUri === 'string' ? a.fileUri.trim() : '';
    let candidatePreview =
      (typeof a.previewUrl === 'string' && a.previewUrl.trim()) ||
      (typeof a.dataUrl === 'string' && a.dataUrl.trim()) ||
      '';

    const rawMime = typeof a.mimeType === 'string' && a.mimeType.trim() ? a.mimeType.trim().slice(0, 64) : '';
    if (!candidatePreview && typeof a.base64Data === 'string' && a.base64Data.trim()) {
      const b64 = a.base64Data.trim();
      candidatePreview = b64.startsWith('data:')
        ? b64
        : `data:${rawMime || 'application/octet-stream'};base64,${b64}`;
    }
    if (!candidatePreview && candidateUrl) {
      candidatePreview = candidateUrl;
    }

    const name = String(a.name || 'Lampiran').trim().slice(0, 128) || 'Lampiran';
    const attType = inferAttachmentType(a.type, rawMime, name, candidatePreview || candidateUrl);
    const mimeType =
      rawMime ||
      (attType === 'image'
        ? 'image/jpeg'
        : attType === 'video'
        ? 'video/mp4'
        : attType === 'audio'
        ? 'audio/webm'
        : 'application/octet-stream');

    const attId = sanitizeFirestoreDocId(a.id) || `att_${msgId}_${i}`;
    const dedupKey = `${attType}:${attId}:${name}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    let safePreview = '';
    if (candidatePreview) {
      if (candidatePreview.startsWith('http://') || candidatePreview.startsWith('https://')) {
        safePreview = candidatePreview.slice(0, 4000);
      } else if (candidatePreview.length <= 200000 && candidatePreview.length <= remainingPreviewBudget) {
        safePreview = candidatePreview;
        remainingPreviewBudget -= safePreview.length;
      }
    }

    const isGif = Boolean(
      a.isGif ||
        mimeType === 'image/gif' ||
        /\.gif(\?|$)/i.test(name) ||
        safePreview.startsWith('data:image/gif')
    );

    const entry: Record<string, any> = {
      id: attId.slice(0, 64),
      name,
      size: typeof a.size === 'number' && Number.isFinite(a.size) ? Math.max(0, Math.round(a.size)) : 0,
      mimeType,
      type: attType,
      previewUrl: safePreview,
    };

    if (candidateUrl && candidateUrl.length <= 4000) {
      entry.originalUrl = candidateUrl;
    }
    if (candidateFileUri && candidateFileUri.length <= 4000) {
      entry.fileUri = candidateFileUri;
    }
    if (isGif) entry.isGif = true;
    if (a.gifMeta && typeof a.gifMeta === 'object') {
      const gm: Record<string, any> = {};
      if (typeof a.gifMeta.frameCount === 'number' && Number.isFinite(a.gifMeta.frameCount)) {
        gm.frameCount = a.gifMeta.frameCount;
      }
      if (typeof a.gifMeta.durationMs === 'number' && Number.isFinite(a.gifMeta.durationMs)) {
        gm.durationMs = a.gifMeta.durationMs;
      }
      if (typeof a.gifMeta.hasAudio === 'boolean') {
        gm.hasAudio = a.gifMeta.hasAudio;
      }
      if (Object.keys(gm).length > 0) entry.gifMeta = gm;
    }
    if (typeof a.duration === 'number' && Number.isFinite(a.duration)) {
      entry.duration = Math.max(0, Math.round(a.duration * 10) / 10);
    }
    if (Array.isArray(a.waveform)) {
      entry.waveform = a.waveform
        .slice(0, 64)
        .map((n: unknown) => Math.max(0.05, Math.min(1, Number(n) || 0.2)));
    }

    normalizedAttachments.push(entry);
  }

  let normalizedLinks: Record<string, any>[] | undefined;
  if (Array.isArray(msg.groundingLinks) && msg.groundingLinks.length > 0) {
    const cleanLinks = msg.groundingLinks
      .slice(0, 20)
      .filter((g: any) => g && typeof g.uri === 'string' && g.uri.trim())
      .map((g: any) => ({
        title: String(g.title || '').slice(0, 200),
        uri: String(g.uri).trim().slice(0, 1000),
      }));
    if (cleanLinks.length > 0) normalizedLinks = cleanLinks;
  }

  return {
    ...(normalizedAttachments.length > 0 ? { attachments: normalizedAttachments } : {}),
    ...(safeImageUri ? { imageUri: safeImageUri } : {}),
    ...(safeVideoUri ? { videoUri: safeVideoUri } : {}),
    ...(safeAudioUri ? { audioUri: safeAudioUri } : {}),
    ...(normalizedLinks ? { groundingLinks: normalizedLinks } : {}),
  };
}

export async function pushSnapshotToDatabase(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  email: string | undefined,
  payload: SyncPushPayload,
  options?: {
    tombstones?: SyncTombstones;
    peerArchivedConvIds?: Set<string>;
    existingSnapshot?: DatabaseSyncSnapshot | null;
  }
): Promise<SyncWriteSummary> {
  const tombstones = options?.tombstones || emptyTombstones();
  const peerArchivedConvIds = options?.peerArchivedConvIds || new Set<string>();
  const existingSnap = options?.existingSnapshot || null;
  const summary: SyncWriteSummary = {
    profileUpdated: false,
    settingsUpdated: false,
    conversationsWritten: 0,
    messagesWritten: 0,
    libraryWritten: 0,
    warnings: [],
  };

  const existingConvMap = new Map<string, Record<string, any>>();
  if (existingSnap?.conversations) {
    for (const c of existingSnap.conversations) {
      if (c?.id) existingConvMap.set(c.id, c);
    }
  }
  const existingMsgMap = new Map<string, Record<string, any>>();
  const hydratedMsgConvIds = new Set<string>();
  if (existingSnap?.messagesByConversation) {
    for (const [cId, msgs] of Object.entries(existingSnap.messagesByConversation)) {
      hydratedMsgConvIds.add(cId);
      for (const m of msgs) {
        if (m?.id) existingMsgMap.set(`${cId}:${m.id}`, m);
      }
    }
  }
  const existingLibMap = new Map<string, Record<string, any>>();
  if (existingSnap?.library) {
    for (const l of existingSnap.library) {
      if (l?.id) existingLibMap.set(l.id, l);
    }
  }

  const profileAndSettingsOps: Array<{ kind: 'profile' | 'settings'; op: Record<string, any> }> = [];

  // 1. User Profile (reuse existingSnapshot.profile when available and skip no-op writes)
  if (payload.profile && typeof payload.profile === 'object') {
    const existing = existingSnap
      ? { exists: Boolean(existingSnap.profile), data: existingSnap.profile }
      : await getDocRest(projectId, databaseId, idToken, ['users', uid]);
    const safeDisplayName = String(payload.profile.displayName || existing.data?.displayName || 'Pengguna').slice(0, 100);
    const safePhoto = String(payload.profile.photoURL || existing.data?.photoURL || '').slice(0, 500);
    const safeTheme = ['light', 'dark', 'system'].includes(payload.profile.theme)
      ? payload.profile.theme
      : existing.data?.theme || 'system';

    if (existing.exists) {
      const unchanged =
        (existing.data?.displayName || '') === safeDisplayName &&
        (existing.data?.photoURL || '') === safePhoto &&
        (existing.data?.theme || 'system') === safeTheme;
      if (!unchanged) {
        profileAndSettingsOps.push({
          kind: 'profile',
          op: buildServerWriteOp(
            projectId,
            databaseId,
            ['users', uid],
            {
              userId: uid,
              email: existing.data?.email || email || `${uid}@user.local`,
              displayName: safeDisplayName,
              photoURL: safePhoto,
              theme: safeTheme,
              ...(existing.data?.createdAt ? { createdAt: existing.data.createdAt } : {}),
            },
            {
              mode: 'update',
              updateFieldMask: ['displayName', 'photoURL', 'theme', 'updatedAt'],
              setUpdatedAt: true,
            }
          ),
        });
      }
    } else {
      const safeEmail = String(payload.profile.email || email || `${uid}@user.local`).slice(0, 150);
      profileAndSettingsOps.push({
        kind: 'profile',
        op: buildServerWriteOp(
          projectId,
          databaseId,
          ['users', uid],
          {
            userId: uid,
            email: safeEmail,
            displayName: safeDisplayName,
            photoURL: safePhoto,
            theme: safeTheme,
          },
          { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
        ),
      });
    }
  }

  // 2. Sync Settings (reuse existingSnapshot.settings when available and skip no-op writes)
  if (payload.settings && typeof payload.settings === 'object') {
    const existing = existingSnap
      ? { exists: Boolean(existingSnap.settings), data: existingSnap.settings }
      : await getDocRest(projectId, databaseId, idToken, ['users', uid, 'sync', 'settings']);
    const allowedSettingsFields: Record<string, any> = {};
    const copyStr = (k: string, max: number, enumSet?: string[]) => {
      const v = payload.settings?.[k];
      if (typeof v === 'string') {
        if (!enumSet || enumSet.includes(v)) {
          allowedSettingsFields[k] = v.slice(0, max);
        }
      }
    };
    const copyBool = (k: string) => {
      const v = payload.settings?.[k];
      if (typeof v === 'boolean') allowedSettingsFields[k] = v;
    };

    copyStr('username', 100);
    copyStr('language', 20, ['Indonesia', 'English']);
    copyStr('tone', 40);
    copyStr('languageStyle', 40);
    copyStr('customPrompt', 4000);
    copyStr('theme', 40);
    copyStr('accentColor', 40);
    copyBool('darkMode');
    copyStr('fontSize', 20, ['kecil', 'normal', 'besar']);
    copyBool('enterToSend');
    copyBool('webSearchDefault');
    copyBool('homepageSuggestions');
    copyBool('voiceEnabled');
    copyStr('voicePersona', 40);
    copyStr('geminiVoice', 40);
    copyStr('voiceLanguage', 20, ['auto', 'id-ID', 'en-US']);
    copyStr('speechSpeed', 20, ['0.75x', '1x', '1.25x', '1.5x']);
    copyBool('saveChatHistory');
    copyBool('memoryEnabled');
    copyBool('autoMemoryExtraction');
    copyStr('userBio', 2000);
    copyStr('responsePreferences', 2000);
    copyStr('memorySummary', 8000);
    copyStr('memorySummaryUpdatedAt', 60);

    const keysChanged = Object.keys(allowedSettingsFields).filter(
      (k) => !existing.exists || existing.data?.[k] !== allowedSettingsFields[k]
    );
    if (keysChanged.length > 0) {
      if (existing.exists) {
        profileAndSettingsOps.push({
          kind: 'settings',
          op: buildServerWriteOp(
            projectId,
            databaseId,
            ['users', uid, 'sync', 'settings'],
            {
              id: 'settings',
              userId: uid,
              source: payload.source,
              ...allowedSettingsFields,
            },
            {
              mode: 'update',
              updateFieldMask: ['source', ...keysChanged, 'updatedAt'],
              setUpdatedAt: true,
            }
          ),
        });
      } else {
        profileAndSettingsOps.push({
          kind: 'settings',
          op: buildServerWriteOp(
            projectId,
            databaseId,
            ['users', uid, 'sync', 'settings'],
            {
              id: 'settings',
              userId: uid,
              source: payload.source,
              ...allowedSettingsFields,
            },
            { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
          ),
        });
      }
    }
  }

  if (profileAndSettingsOps.length > 0) {
    const psRes = await commitWritesBatchRest(
      projectId,
      databaseId,
      idToken,
      profileAndSettingsOps.map((item) => item.op),
      10
    );
    if (psRes.succeeded > 0) {
      if (profileAndSettingsOps.some((x) => x.kind === 'profile')) summary.profileUpdated = true;
      if (profileAndSettingsOps.some((x) => x.kind === 'settings')) summary.settingsUpdated = true;
    }
    for (const err of psRes.errors) summary.warnings.push(`profile/settings write: ${err}`);
  }

  // 3. Conversations (collect writeOps and batch-commit BEFORE messages so parent ownership rules always pass)
  const knownConvIds = new Set<string>(existingConvMap.keys());
  const convWriteOps: Record<string, any>[] = [];

  if (Array.isArray(payload.conversations)) {
    for (const conv of payload.conversations) {
      const convId = sanitizeFirestoreDocId(conv?.id);
      if (!convId) continue;

      const convTombMs = tombstones.deletedConversations[convId] || 0;
      const convActivityMs = Math.max(toIsoMillis(conv.updatedAt), toIsoMillis(conv.createdAt));
      if (convTombMs > 0 && (!convActivityMs || convActivityMs <= convTombMs)) {
        continue;
      }

      const cachedConv = existingConvMap.get(convId);
      const existing = cachedConv
        ? { exists: true, data: cachedConv }
        : await getDocRest(projectId, databaseId, idToken, ['conversations', convId]);

      if (existing.exists) knownConvIds.add(convId);

      const title = String(conv.title || existing.data?.title || 'Percakapan').slice(0, 200) || 'Percakapan';
      const model = String(conv.model || existing.data?.model || 'gemini-3.5-flash').slice(0, 100);
      const mode = String(conv.mode || existing.data?.mode || 'general').slice(0, 50);
      const incomingArchived = typeof conv.archived === 'boolean' ? conv.archived : peerArchivedConvIds.has(convId);

      if (existing.exists) {
        const existingTitle = String(existing.data?.title || '').trim();
        const isGenericExistingTitle =
          !existingTitle ||
          existingTitle === 'Percakapan' ||
          existingTitle === 'Percakapan Baru' ||
          existingTitle === 'Percakapan Tanpa Judul';
        const effectiveTitle = isGenericExistingTitle ? title : existingTitle;
        const existingArchived = Boolean(existing.data?.archived);
        const existingMs = Math.max(toIsoMillis(existing.data?.updatedAt), toIsoMillis(existing.data?.createdAt));
        const shouldSyncArchived =
          incomingArchived !== existingArchived && (!convActivityMs || !existingMs || convActivityMs >= existingMs);

        if (
          existingTitle === effectiveTitle &&
          existing.data?.model === model &&
          existing.data?.mode === mode &&
          !shouldSyncArchived
        ) {
          continue;
        }
        const updatePayload: Record<string, any> = {
          id: convId,
          userId: uid,
          title: effectiveTitle,
          model,
          mode,
          ...(shouldSyncArchived ? { archived: incomingArchived } : {}),
        };
        const mask = ['title', 'model', 'mode', 'updatedAt'];
        if (shouldSyncArchived) {
          mask.push('archived', 'archivedAt');
          if (!incomingArchived) {
            updatePayload.archivedAt = null;
          }
        }
        convWriteOps.push(
          buildServerWriteOp(projectId, databaseId, ['conversations', convId], updatePayload, {
            mode: 'update',
            updateFieldMask: mask,
            setUpdatedAt: true,
            setArchivedAt: shouldSyncArchived && incomingArchived,
          })
        );
      } else {
        // Never resurrect an archived conversation onto Android if peer already archived & removed it from active list
        if (incomingArchived) {
          continue;
        }
        knownConvIds.add(convId);
        convWriteOps.push(
          buildServerWriteOp(
            projectId,
            databaseId,
            ['conversations', convId],
            { id: convId, userId: uid, title, model, mode, archived: false },
            { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
          )
        );
      }
    }
  }

  // 4. Messages (collect writeOps; fallback-create missing parents in convWriteOps first)
  const msgWriteOps: Record<string, any>[] = [];
  if (Array.isArray(payload.messages)) {
    for (const msg of payload.messages) {
      const msgId = sanitizeFirestoreDocId(msg?.id);
      const convId = sanitizeFirestoreDocId(msg?.conversationId);
      if (!msgId || !convId) continue;

      const convTombMs = tombstones.deletedConversations[convId] || 0;
      const msgTombMs = tombstones.deletedMessages[`${convId}:${msgId}`] || 0;
      const msgActivityMs = Math.max(toIsoMillis(msg.editedAt), toIsoMillis(msg.createdAt), toIsoMillis(msg.createdAtIso));
      if (convTombMs > 0 && (!msgActivityMs || msgActivityMs <= convTombMs)) continue;
      if (msgTombMs > 0 && (!msgActivityMs || msgActivityMs <= msgTombMs)) continue;

      if (!knownConvIds.has(convId)) {
        const parentCheck = await getDocRest(projectId, databaseId, idToken, ['conversations', convId]);
        if (!parentCheck.exists) {
          if (peerArchivedConvIds.has(convId)) continue;
          const fallbackTitle = String(msg.content || msg.text || 'Percakapan').slice(0, 80) || 'Percakapan';
          convWriteOps.push(
            buildServerWriteOp(
              projectId,
              databaseId,
              ['conversations', convId],
              {
                id: convId,
                userId: uid,
                title: fallbackTitle,
                model: String(msg.model || 'gemini-3.5-flash').slice(0, 100),
                mode: String(msg.mode || 'general').slice(0, 50),
                archived: false,
              },
              { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
            )
          );
        }
        knownConvIds.add(convId);
      }

      const role = normalizeMessageRole(msg.role);
      const safeContent = String(msg.content ?? msg.text ?? '').slice(0, 48000);
      const media = normalizeMessageMediaForFirestore(msg, msgId);
      const safeThinking =
        typeof msg.thinkingProcess === 'string' && msg.thinkingProcess
          ? msg.thinkingProcess.slice(0, 48000)
          : undefined;

      const cachedMsg = existingMsgMap.get(`${convId}:${msgId}`);
      const existingMsg = cachedMsg
        ? { exists: true, data: cachedMsg }
        : hydratedMsgConvIds.has(convId) && existingSnap
        ? { exists: false, data: null }
        : await getDocRest(projectId, databaseId, idToken, ['conversations', convId, 'messages', msgId]);

      if (existingMsg.exists && existingMsg.data) {
        const ex = existingMsg.data;
        const patchFields: Record<string, any> = {};
        const mask: string[] = [];

        const existingContent = typeof ex.content === 'string' ? ex.content : '';
        const srcEditedMs = toIsoMillis(msg.editedAt);
        const dstEditedMs = toIsoMillis(ex.editedAt);
        const isNewerEdit = srcEditedMs > 0 && srcEditedMs > dstEditedMs && safeContent !== existingContent;

        if ((safeContent && !existingContent.trim()) || isNewerEdit) {
          patchFields.content = safeContent;
          mask.push('content');
        }
        if (media.attachments && (!Array.isArray(ex.attachments) || ex.attachments.length < media.attachments.length)) {
          patchFields.attachments = media.attachments;
          mask.push('attachments');
        }
        if (media.imageUri && !ex.imageUri) {
          patchFields.imageUri = media.imageUri;
          mask.push('imageUri');
        }
        if (media.videoUri && !ex.videoUri) {
          patchFields.videoUri = media.videoUri;
          mask.push('videoUri');
        }
        if (media.audioUri && !ex.audioUri) {
          patchFields.audioUri = media.audioUri;
          mask.push('audioUri');
        }
        if (media.groundingLinks && (!Array.isArray(ex.groundingLinks) || ex.groundingLinks.length === 0)) {
          patchFields.groundingLinks = media.groundingLinks;
          mask.push('groundingLinks');
        }
        if (safeThinking && !ex.thinkingProcess) {
          patchFields.thinkingProcess = safeThinking;
          mask.push('thinkingProcess');
        }

        if (mask.length === 0) continue;

        msgWriteOps.push(
          buildServerWriteOp(
            projectId,
            databaseId,
            ['conversations', convId, 'messages', msgId],
            {
              id: msgId,
              conversationId: convId,
              userId: uid,
              role,
              content: patchFields.content ?? ex.content ?? safeContent,
              ...patchFields,
            },
            {
              mode: 'update',
              updateFieldMask: [...mask, 'editedAt'],
              setEditedAt: true,
            }
          )
        );
        continue;
      }

      const fields: Record<string, any> = {
        id: msgId,
        conversationId: convId,
        userId: uid,
        role,
        content: safeContent,
      };
      const preservedIso =
        typeof msg.createdAtIso === 'string' && msg.createdAtIso.trim()
          ? msg.createdAtIso.trim().slice(0, 60)
          : typeof msg.createdAt === 'string' && msg.createdAt.trim()
          ? msg.createdAt.trim().slice(0, 60)
          : '';
      if (preservedIso) fields.createdAtIso = preservedIso;
      if (typeof msg.model === 'string' && msg.model) fields.model = msg.model.slice(0, 96);
      if (typeof msg.mode === 'string' && msg.mode) fields.mode = msg.mode.slice(0, 48);
      if (safeThinking) fields.thinkingProcess = safeThinking;
      if (media.imageUri) fields.imageUri = media.imageUri;
      if (media.videoUri) fields.videoUri = media.videoUri;
      if (media.audioUri) fields.audioUri = media.audioUri;
      if (media.attachments) fields.attachments = media.attachments;
      if (media.groundingLinks) fields.groundingLinks = media.groundingLinks;

      msgWriteOps.push(
        buildServerWriteOp(projectId, databaseId, ['conversations', convId, 'messages', msgId], fields, {
          mode: 'create',
          setCreatedAt: true,
        })
      );
    }
  }

  if (convWriteOps.length > 0) {
    const convCommit = await commitWritesBatchRest(projectId, databaseId, idToken, convWriteOps, 150);
    summary.conversationsWritten += convCommit.succeeded;
    for (const err of convCommit.errors) summary.warnings.push(`conv batch: ${err}`);
  }

  // 5. Library items
  const libWriteOps: Record<string, any>[] = [];
  if (Array.isArray(payload.library)) {
    for (const item of payload.library) {
      const itemId = sanitizeFirestoreDocId(item?.id);
      if (!itemId) continue;

      const libTombMs = tombstones.deletedLibrary[itemId] || 0;
      const itemActivityMs = Math.max(toIsoMillis(item.updatedAtIso), toIsoMillis(item.updatedAt), toIsoMillis(item.createdAtIso));
      if (libTombMs > 0 && (!itemActivityMs || itemActivityMs <= libTombMs)) {
        continue;
      }

      const cachedLib = existingLibMap.get(itemId);
      const existingLib = cachedLib
        ? { exists: true, data: cachedLib }
        : existingSnap && existingSnap.library.length < 50
        ? { exists: false, data: null }
        : await getDocRest(projectId, databaseId, idToken, ['users', uid, 'library', itemId]);

      if (existingLib.exists) {
        const needsBackfill =
          (typeof item.previewUrl === 'string' && item.previewUrl && !existingLib.data?.previewUrl) ||
          (Array.isArray(item.archivedMessages) &&
            item.archivedMessages.length > 0 &&
            (!Array.isArray(existingLib.data?.archivedMessages) ||
              existingLib.data.archivedMessages.length < item.archivedMessages.length));
        if (!needsBackfill) continue;

        const patch: Record<string, any> = {
          id: itemId,
          userId: uid,
          title: String(item.title || existingLib.data?.title || 'Item Pustaka').slice(0, 200) || 'Item Pustaka',
          category: item.category || existingLib.data?.category || 'archive',
          kind: item.kind || existingLib.data?.kind || 'note',
          type: String(item.type || existingLib.data?.type || 'Item').slice(0, 100),
          date: String(item.date || existingLib.data?.date || '').slice(0, 60),
        };
        const mask: string[] = [];
        if (typeof item.previewUrl === 'string' && item.previewUrl.length <= 210000 && !existingLib.data?.previewUrl) {
          patch.previewUrl = item.previewUrl;
          mask.push('previewUrl');
        }
        if (Array.isArray(item.archivedMessages) && item.archivedMessages.length > 0) {
          patch.archivedMessages = item.archivedMessages.slice(-200);
          mask.push('archivedMessages');
        }
        if (mask.length === 0) continue;

        libWriteOps.push(
          buildServerWriteOp(projectId, databaseId, ['users', uid, 'library', itemId], patch, {
            mode: 'update',
            updateFieldMask: [...mask, 'updatedAt'],
            setUpdatedAt: true,
          })
        );
        continue;
      }

      const fields: Record<string, any> = {
        id: itemId,
        userId: uid,
        title: String(item.title || 'Item Pustaka').slice(0, 200) || 'Item Pustaka',
        category: item.category || 'archive',
        kind: item.kind || 'note',
        type: String(item.type || 'Item').slice(0, 100),
        date: String(item.date || '').slice(0, 60),
      };
      if (typeof item.size === 'string') fields.size = item.size.slice(0, 40);
      if (typeof item.previewUrl === 'string' && item.previewUrl.length <= 210000) {
        fields.previewUrl = item.previewUrl;
      }
      if (typeof item.imageMediaKey === 'string') fields.imageMediaKey = item.imageMediaKey.slice(0, 128);
      if (typeof item.snippet === 'string') fields.snippet = item.snippet.slice(0, 1000);
      if (typeof item.badge === 'string') fields.badge = item.badge.slice(0, 50);
      if (typeof item.sourceConvId === 'string') fields.sourceConvId = item.sourceConvId.slice(0, 128);
      if (typeof item.sourceMessageId === 'string') fields.sourceMessageId = item.sourceMessageId.slice(0, 128);
      if (typeof item.model === 'string') fields.model = item.model.slice(0, 100);
      if (typeof item.mode === 'string') fields.mode = item.mode.slice(0, 50);
      if (Array.isArray(item.archivedMessages) && item.archivedMessages.length > 0) {
        fields.archivedMessages = item.archivedMessages.slice(-200);
      }

      libWriteOps.push(
        buildServerWriteOp(projectId, databaseId, ['users', uid, 'library', itemId], fields, {
          mode: 'create',
          setCreatedAt: true,
          setUpdatedAt: true,
        })
      );
    }
  }

  const [msgCommit, libCommit] = await Promise.all([
    msgWriteOps.length > 0
      ? commitWritesBatchRest(projectId, databaseId, idToken, msgWriteOps, 100)
      : Promise.resolve({ succeeded: 0, errors: [] }),
    libWriteOps.length > 0
      ? commitWritesBatchRest(projectId, databaseId, idToken, libWriteOps, 100)
      : Promise.resolve({ succeeded: 0, errors: [] }),
  ]);

  summary.messagesWritten += msgCommit.succeeded;
  summary.libraryWritten += libCommit.succeeded;
  for (const err of msgCommit.errors) summary.warnings.push(`msg batch: ${err}`);
  for (const err of libCommit.errors) summary.warnings.push(`library batch: ${err}`);

  return summary;
}

function flattenMessages(map: Record<string, Record<string, any>[]>): Record<string, any>[] {
  const out: Record<string, any>[] = [];
  for (const [convId, list] of Object.entries(map)) {
    for (const msg of list) {
      out.push({ ...msg, conversationId: msg.conversationId || convId });
    }
  }
  return out;
}

export async function deleteEntitiesAcrossDatabases(options: {
  idToken: string;
  uid: string;
  source?: 'web' | 'android' | 'backend';
  conversations?: string[];
  messages?: Array<{ conversationId: string; messageId: string }>;
  library?: string[];
}): Promise<{
  deletedConversations: number;
  deletedMessages: number;
  deletedLibrary: number;
}> {
  const cfg = resolveSharedDatabaseIds();
  const dbIds = cfg.webDatabaseId === cfg.androidDatabaseId
    ? [cfg.webDatabaseId]
    : [cfg.webDatabaseId, cfg.androidDatabaseId];

  const convIds = (options.conversations || []).map(sanitizeFirestoreDocId).filter(Boolean);
  const msgPairs = (options.messages || [])
    .map((m) => ({
      conversationId: sanitizeFirestoreDocId(m?.conversationId),
      messageId: sanitizeFirestoreDocId(m?.messageId),
    }))
    .filter((m) => m.conversationId && m.messageId);
  const libIds = (options.library || []).map(sanitizeFirestoreDocId).filter(Boolean);

  const nowMs = Date.now();
  const deltaTombstones = emptyTombstones();
  for (const c of convIds) deltaTombstones.deletedConversations[c] = nowMs;
  for (const m of msgPairs) deltaTombstones.deletedMessages[`${m.conversationId}:${m.messageId}`] = nowMs;
  for (const l of libIds) deltaTombstones.deletedLibrary[l] = nowMs;

  let deletedConversations = 0;
  let deletedMessages = 0;
  let deletedLibrary = 0;

  await Promise.all(
    dbIds.map(async (dbId) => {
      const { exists, tombstones } = await readTombstonesRest(cfg.projectId, dbId, options.idToken, options.uid);
      const merged = mergeTombstones(tombstones, deltaTombstones);
      await writeTombstonesRest(cfg.projectId, dbId, options.idToken, options.uid, merged, exists).catch(() => {});

      const segsToDelete: string[][] = [];
      for (const cId of convIds) {
        const msgList = await listCollectionRest(
          cfg.projectId,
          dbId,
          options.idToken,
          ['conversations', cId],
          'messages',
          100,
          500
        ).catch(() => ({ items: [] }));
        for (const msgDoc of msgList.items) {
          if (msgDoc?.id) segsToDelete.push(['conversations', cId, 'messages', msgDoc.id]);
        }
        segsToDelete.push(['conversations', cId]);
      }

      for (const m of msgPairs) {
        segsToDelete.push(['conversations', m.conversationId, 'messages', m.messageId]);
      }
      for (const lId of libIds) {
        segsToDelete.push(['users', options.uid, 'library', lId]);
      }

      if (segsToDelete.length > 0) {
        await deleteDocsBatchRest(cfg.projectId, dbId, options.idToken, segsToDelete).catch(() => 0);
      }
    })
  );

  deletedConversations = convIds.length;
  deletedMessages = msgPairs.length;
  deletedLibrary = libIds.length;

  const scopes: string[] = [];
  if (convIds.length > 0) scopes.push('conversations');
  if (msgPairs.length > 0 || convIds.length > 0) scopes.push('messages');
  if (libIds.length > 0) scopes.push('library');
  if (scopes.length > 0) {
    broadcastSyncEvent(options.uid, {
      source: options.source || 'web',
      direction: 'delete',
      scopes,
      summary: {
        conversations: deletedConversations,
        messages: deletedMessages,
        library: deletedLibrary,
      },
    });
    publishRtdbSyncPulseRest(cfg.databaseURL, options.idToken, options.uid, {
      source: options.source || 'web',
      direction: 'delete',
      scopes,
    }).catch(() => {});
  }

  return { deletedConversations, deletedMessages, deletedLibrary };
}

export async function clearTombstonesAcrossDatabases(options: {
  idToken: string;
  uid: string;
  conversations?: string[];
  messages?: Array<{ conversationId: string; messageId: string }>;
  library?: string[];
}): Promise<void> {
  const cfg = resolveSharedDatabaseIds();
  const dbIds = cfg.webDatabaseId === cfg.androidDatabaseId
    ? [cfg.webDatabaseId]
    : [cfg.webDatabaseId, cfg.androidDatabaseId];

  const convIds = new Set((options.conversations || []).map(sanitizeFirestoreDocId).filter(Boolean));
  const msgKeys = new Set(
    (options.messages || [])
      .map((m) => `${sanitizeFirestoreDocId(m?.conversationId)}:${sanitizeFirestoreDocId(m?.messageId)}`)
      .filter((k) => !k.startsWith(':') && !k.endsWith(':'))
  );
  const libIds = new Set((options.library || []).map(sanitizeFirestoreDocId).filter(Boolean));

  await Promise.all(
    dbIds.map(async (dbId) => {
      const { exists, tombstones } = await readTombstonesRest(cfg.projectId, dbId, options.idToken, options.uid);
      if (!exists) return;
      let changed = false;
      for (const c of convIds) {
        if (c in tombstones.deletedConversations) {
          delete tombstones.deletedConversations[c];
          changed = true;
        }
      }
      for (const mk of msgKeys) {
        if (mk in tombstones.deletedMessages) {
          delete tombstones.deletedMessages[mk];
          changed = true;
        }
      }
      for (const l of libIds) {
        if (l in tombstones.deletedLibrary) {
          delete tombstones.deletedLibrary[l];
          changed = true;
        }
      }
      if (changed) {
        await writeTombstonesRest(cfg.projectId, dbId, options.idToken, options.uid, tombstones, true).catch(() => {});
      }
    })
  );
}

export async function runTwoWayDatabaseSync(options: {
  idToken: string;
  uid: string;
  email?: string;
  direction: 'bidirectional' | 'web-to-android' | 'android-to-web';
  webDatabaseId?: string;
  androidDatabaseId?: string;
  conversationId?: string;
  limit?: number;
}) {
  const cfg = resolveSharedDatabaseIds();
  const projectId = cfg.projectId;
  const webDbId = options.webDatabaseId || cfg.webDatabaseId;
  const androidDbId = options.androidDatabaseId || cfg.androidDatabaseId;
  const limitCount = options.limit ?? 25;

  const [webSnap, androidSnap, webTombRes, androidTombRes] = await Promise.all([
    pullDatabaseSnapshot(projectId, webDbId, options.idToken, options.uid, {
      limit: limitCount,
      includeMessages: true,
      conversationId: options.conversationId,
    }),
    webDbId === androidDbId
      ? Promise.resolve(null)
      : pullDatabaseSnapshot(projectId, androidDbId, options.idToken, options.uid, {
          limit: limitCount,
          includeMessages: true,
          conversationId: options.conversationId,
        }),
    readTombstonesRest(projectId, webDbId, options.idToken, options.uid),
    webDbId === androidDbId
      ? Promise.resolve({ exists: false, tombstones: emptyTombstones() })
      : readTombstonesRest(projectId, androidDbId, options.idToken, options.uid),
  ]);

  const mergedTombstones = mergeTombstones(webTombRes.tombstones, androidTombRes.tombstones);

  // Sync merged tombstones back if one DB had deletions the other hasn't seen yet
  if (androidSnap && androidSnap.reachable) {
    const webChanged = JSON.stringify(webTombRes.tombstones) !== JSON.stringify(mergedTombstones);
    const androidChanged = JSON.stringify(androidTombRes.tombstones) !== JSON.stringify(mergedTombstones);
    if (webChanged) {
      await writeTombstonesRest(projectId, webDbId, options.idToken, options.uid, mergedTombstones, webTombRes.exists).catch(() => {});
    }
    if (androidChanged) {
      await writeTombstonesRest(projectId, androidDbId, options.idToken, options.uid, mergedTombstones, androidTombRes.exists).catch(() => {});
    }

    // Reconcile lingering deleted items from either DB so deletions stay deleted
    const cleanLingering = async (snap: DatabaseSyncSnapshot, dbId: string) => {
      const delSegs: string[][] = [];
      for (const conv of snap.conversations) {
        const tombMs = mergedTombstones.deletedConversations[conv.id];
        const actMs = Math.max(toIsoMillis(conv.updatedAt), toIsoMillis(conv.createdAt));
        if (tombMs && (!actMs || actMs <= tombMs)) {
          const msgList = snap.messagesByConversation[conv.id] || [];
          for (const m of msgList) {
            if (m?.id) delSegs.push(['conversations', conv.id, 'messages', m.id]);
          }
          delSegs.push(['conversations', conv.id]);
        }
      }
      for (const [cId, msgs] of Object.entries(snap.messagesByConversation)) {
        for (const m of msgs) {
          const tombMs = mergedTombstones.deletedMessages[`${cId}:${m.id}`];
          const actMs = Math.max(toIsoMillis(m.editedAt), toIsoMillis(m.createdAt), toIsoMillis(m.createdAtIso));
          if (tombMs && (!actMs || actMs <= tombMs)) {
            delSegs.push(['conversations', cId, 'messages', m.id]);
          }
        }
      }
      for (const lib of snap.library) {
        const tombMs = mergedTombstones.deletedLibrary[lib.id];
        const actMs = Math.max(toIsoMillis(lib.updatedAtIso), toIsoMillis(lib.updatedAt), toIsoMillis(lib.createdAtIso));
        if (tombMs && (!actMs || actMs <= tombMs)) {
          delSegs.push(['users', options.uid, 'library', lib.id]);
        }
      }
      if (delSegs.length > 0) {
        await deleteDocsBatchRest(projectId, dbId, options.idToken, delSegs).catch(() => 0);
      }
    };
    await Promise.all([
      cleanLingering(webSnap, webDbId),
      cleanLingering(androidSnap, androidDbId),
    ]);
  }

  // Detect conversations archived on Android (saved in Android Library with sourceConvId & removed from active Android conversations)
  const webArchivedConvIds = new Set(webSnap.conversations.filter((c) => c.archived === true).map((c) => c.id));
  const androidActiveConvIds = new Set((androidSnap?.conversations || []).filter((c) => c.archived !== true).map((c) => c.id));
  const androidArchivedSourceIds = new Set<string>();
  if (androidSnap) {
    for (const lib of androidSnap.library) {
      if (lib.kind === 'chat' && typeof lib.sourceConvId === 'string' && lib.sourceConvId) {
        if (!androidActiveConvIds.has(lib.sourceConvId)) {
          const matchingWeb = webSnap.conversations.find((c) => c.id === lib.sourceConvId);
          const libMs = Math.max(toIsoMillis(lib.updatedAtIso), toIsoMillis(lib.createdAtIso));
          const webMs = matchingWeb ? Math.max(toIsoMillis(matchingWeb.updatedAt), toIsoMillis(matchingWeb.createdAt)) : 0;
          if (!matchingWeb || libMs >= webMs) {
            androidArchivedSourceIds.add(lib.sourceConvId);
          }
        }
      }
    }
  }

  let webToAndroid: SyncWriteSummary | null = null;
  let androidToWeb: SyncWriteSummary | null = null;

  if (
    androidSnap &&
    androidSnap.reachable &&
    (options.direction === 'web-to-android' || options.direction === 'bidirectional')
  ) {
    webToAndroid = await pushSnapshotToDatabase(
      projectId,
      androidDbId,
      options.idToken,
      options.uid,
      options.email,
      {
        source: 'web',
        profile: webSnap.profile,
        settings: webSnap.settings,
        conversations: webSnap.conversations,
        messages: flattenMessages(webSnap.messagesByConversation),
        library: webSnap.library,
      },
      {
        tombstones: mergedTombstones,
        peerArchivedConvIds: androidArchivedSourceIds,
        existingSnapshot: androidSnap,
      }
    );
  }

  if (
    androidSnap &&
    androidSnap.reachable &&
    (options.direction === 'android-to-web' || options.direction === 'bidirectional')
  ) {
    // Also mark Web conversations archived if Android archived them recently
    const archivedMirrorConvs = webSnap.conversations
      .filter((c) => androidArchivedSourceIds.has(c.id) && c.archived !== true)
      .map((c) => ({ ...c, archived: true }));

    androidToWeb = await pushSnapshotToDatabase(
      projectId,
      webDbId,
      options.idToken,
      options.uid,
      options.email,
      {
        source: 'android',
        profile: androidSnap.profile,
        settings: androidSnap.settings,
        conversations: [...androidSnap.conversations, ...archivedMirrorConvs],
        messages: flattenMessages(androidSnap.messagesByConversation),
        library: androidSnap.library,
      },
      {
        tombstones: mergedTombstones,
        peerArchivedConvIds: webArchivedConvIds,
        existingSnapshot: webSnap,
      }
    );
  }

  safeLog('sdk_sync_bridge', safeHashId(options.uid), {
    direction: options.direction,
    webReachable: webSnap.reachable,
    androidReachable: androidSnap?.reachable ?? false,
    w2aConvs: webToAndroid?.conversationsWritten ?? 0,
    a2wConvs: androidToWeb?.conversationsWritten ?? 0,
  });

  if (androidToWeb && (androidToWeb.conversationsWritten > 0 || androidToWeb.messagesWritten > 0 || androidToWeb.settingsUpdated || androidToWeb.libraryWritten > 0)) {
    broadcastSyncEvent(options.uid, {
      source: 'android',
      direction: options.direction,
      scopes: ['profile', 'settings', 'conversations', 'messages', 'library'],
      summary: {
        conversations: androidToWeb.conversationsWritten,
        messages: androidToWeb.messagesWritten,
        library: androidToWeb.libraryWritten,
      },
    });
    publishRtdbSyncPulseRest(cfg.databaseURL, options.idToken, options.uid, {
      source: 'android',
      direction: options.direction,
      scopes: ['profile', 'settings', 'conversations', 'messages', 'library'],
      ...(options.conversationId ? { conversationId: options.conversationId } : {}),
    }).catch(() => {});
  }
  if (webToAndroid && (webToAndroid.conversationsWritten > 0 || webToAndroid.messagesWritten > 0 || webToAndroid.settingsUpdated || webToAndroid.libraryWritten > 0)) {
    publishRtdbSyncPulseRest(cfg.databaseURL, options.idToken, options.uid, {
      source: 'web',
      direction: options.direction,
      scopes: ['profile', 'settings', 'conversations', 'messages', 'library'],
      ...(options.conversationId ? { conversationId: options.conversationId } : {}),
    }).catch(() => {});
  }

  return {
    ok: true,
    direction: options.direction,
    projectId,
    databaseURL: cfg.databaseURL,
    webDatabase: {
      databaseId: webDbId,
      reachable: webSnap.reachable,
      counts: {
        conversations: webSnap.conversations.length,
        library: webSnap.library.length,
        hasProfile: Boolean(webSnap.profile),
        hasSettings: Boolean(webSnap.settings),
      },
      warnings: webSnap.warnings,
    },
    androidDatabase: androidSnap
      ? {
          databaseId: androidDbId,
          reachable: androidSnap.reachable,
          counts: {
            conversations: androidSnap.conversations.length,
            library: androidSnap.library.length,
            hasProfile: Boolean(androidSnap.profile),
            hasSettings: Boolean(androidSnap.settings),
          },
          warnings: androidSnap.warnings,
        }
      : { databaseId: androidDbId, reachable: true, unified: true },
    copiedToAndroid: webToAndroid,
    copiedToWeb: androidToWeb,
  };
}

