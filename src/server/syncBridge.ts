import fs from 'fs';
import path from 'path';
import type { Server } from 'http';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { safeHashId, safeLog, verifyFirebaseIdTokenString } from './security/index.ts';

export const DEFAULT_PROJECT_ID = 'gen-lang-client-0860887544';
export const DEFAULT_WEB_DATABASE_ID = 'ai-studio-a423a3c8-ecfe-4009-8c4d-fb5b0fa54d32';
export const DEFAULT_ANDROID_DATABASE_ID = 'ai-studio-android-mariaai-5c4c337e-e796-4170-8cb7-67fea85216dc';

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
  };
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

  wss.on('connection', (ws: WebSocket) => {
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
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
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
  pageSize: number = 50
): Promise<{ items: Record<string, any>[]; error?: string }> {
  const base = firestoreBaseUrl(projectId, databaseId);
  const parentPath = parentSegments.length > 0 ? `/${encodeDocPath(parentSegments)}` : '';
  const url = `${base}${parentPath}/${encodeURIComponent(collectionId)}?pageSize=${Math.min(100, Math.max(1, pageSize))}`;
  const res = await firestoreFetch(url, idToken, { method: 'GET' });
  if (res.status === 404) return { items: [] };
  if (!res.ok) return { items: [], error: res.errorText || `HTTP ${res.status}` };
  const docs = Array.isArray(res.data?.documents) ? res.data.documents : [];
  return { items: docs.map(fromFirestoreDoc) };
}

async function queryUserConversationsRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  limitCount: number = 25
): Promise<{ items: Record<string, any>[]; error?: string }> {
  const base = firestoreBaseUrl(projectId, databaseId);
  const url = `${base}:runQuery`;
  const res = await firestoreFetch(url, idToken, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'conversations' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'userId' },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: Math.min(40, Math.max(1, limitCount)),
      },
    }),
  });
  if (!res.ok) return { items: [], error: res.errorText || `HTTP ${res.status}` };
  const rows = Array.isArray(res.data) ? res.data : [];
  const items = rows
    .map((r: any) => (r?.document ? fromFirestoreDoc(r.document) : null))
    .filter(Boolean) as Record<string, any>[];
  items.sort((a, b) => toIsoMillis(b.updatedAt) - toIsoMillis(a.updatedAt));
  return { items };
}

async function upsertDocWithServerTimeRest(
  projectId: string,
  databaseId: string,
  idToken: string,
  segments: string[],
  fields: Record<string, any>,
  options: {
    mode: 'create' | 'update';
    updateFieldMask?: string[];
    setCreatedAt?: boolean;
    setUpdatedAt?: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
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
  options?: { limit?: number; includeMessages?: boolean }
): Promise<DatabaseSyncSnapshot> {
  const limitCount = Math.min(40, Math.max(1, options?.limit ?? 20));
  const includeMessages = options?.includeMessages !== false;
  const warnings: string[] = [];

  const [profileRes, settingsRes, convRes, libRes] = await Promise.all([
    getDocRest(projectId, databaseId, idToken, ['users', uid]),
    getDocRest(projectId, databaseId, idToken, ['users', uid, 'sync', 'settings']),
    queryUserConversationsRest(projectId, databaseId, idToken, uid, limitCount),
    listCollectionRest(projectId, databaseId, idToken, ['users', uid], 'library', 40),
  ]);

  if (profileRes.error) warnings.push(`profile(${databaseId}): ${profileRes.error}`);
  if (settingsRes.error) warnings.push(`settings(${databaseId}): ${settingsRes.error}`);
  if (convRes.error) warnings.push(`conversations(${databaseId}): ${convRes.error}`);
  if (libRes.error) warnings.push(`library(${databaseId}): ${libRes.error}`);

  const messagesByConversation: Record<string, Record<string, any>[]> = {};
  if (includeMessages && convRes.items.length > 0) {
    await Promise.all(
      convRes.items.slice(0, 20).map(async (conv) => {
        const msgRes = await listCollectionRest(
          projectId,
          databaseId,
          idToken,
          ['conversations', conv.id],
          'messages',
          60
        );
        if (msgRes.error) {
          warnings.push(`messages(${conv.id}): ${msgRes.error}`);
          return;
        }
        msgRes.items.sort((a, b) => toIsoMillis(a.createdAt) - toIsoMillis(b.createdAt));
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

export async function pushSnapshotToDatabase(
  projectId: string,
  databaseId: string,
  idToken: string,
  uid: string,
  email: string | undefined,
  payload: SyncPushPayload
): Promise<SyncWriteSummary> {
  const summary: SyncWriteSummary = {
    profileUpdated: false,
    settingsUpdated: false,
    conversationsWritten: 0,
    messagesWritten: 0,
    libraryWritten: 0,
    warnings: [],
  };

  // 1. User Profile
  if (payload.profile && typeof payload.profile === 'object') {
    const existing = await getDocRest(projectId, databaseId, idToken, ['users', uid]);
    const safeDisplayName = String(payload.profile.displayName || existing.data?.displayName || 'Pengguna').slice(0, 100);
    const safePhoto = String(payload.profile.photoURL || existing.data?.photoURL || '').slice(0, 500);
    const safeTheme = ['light', 'dark', 'system'].includes(payload.profile.theme)
      ? payload.profile.theme
      : existing.data?.theme || 'system';

    if (existing.exists) {
      const res = await upsertDocWithServerTimeRest(
        projectId,
        databaseId,
        idToken,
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
      );
      if (res.ok) summary.profileUpdated = true;
      else if (res.error) summary.warnings.push(`profile write: ${res.error}`);
    } else {
      const safeEmail = String(payload.profile.email || email || `${uid}@user.local`).slice(0, 150);
      const res = await upsertDocWithServerTimeRest(
        projectId,
        databaseId,
        idToken,
        ['users', uid],
        {
          userId: uid,
          email: safeEmail,
          displayName: safeDisplayName,
          photoURL: safePhoto,
          theme: safeTheme,
        },
        { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
      );
      if (res.ok) summary.profileUpdated = true;
      else if (res.error) summary.warnings.push(`profile create: ${res.error}`);
    }
  }

  // 2. Sync Settings
  if (payload.settings && typeof payload.settings === 'object') {
    const existing = await getDocRest(projectId, databaseId, idToken, ['users', uid, 'sync', 'settings']);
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

    const keysChanged = Object.keys(allowedSettingsFields);
    if (keysChanged.length > 0) {
      if (existing.exists) {
        const res = await upsertDocWithServerTimeRest(
          projectId,
          databaseId,
          idToken,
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
        );
        if (res.ok) summary.settingsUpdated = true;
        else if (res.error) summary.warnings.push(`settings update: ${res.error}`);
      } else {
        const res = await upsertDocWithServerTimeRest(
          projectId,
          databaseId,
          idToken,
          ['users', uid, 'sync', 'settings'],
          {
            id: 'settings',
            userId: uid,
            source: payload.source,
            ...allowedSettingsFields,
          },
          { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
        );
        if (res.ok) summary.settingsUpdated = true;
        else if (res.error) summary.warnings.push(`settings create: ${res.error}`);
      }
    }
  }

  // 3. Conversations
  const knownConvIds = new Set<string>();
  if (Array.isArray(payload.conversations)) {
    for (const conv of payload.conversations) {
      const convId = String(conv?.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(convId)) continue;
      knownConvIds.add(convId);

      const existing = await getDocRest(projectId, databaseId, idToken, ['conversations', convId]);
      const title = String(conv.title || existing.data?.title || 'Percakapan').slice(0, 200) || 'Percakapan';
      const model = String(conv.model || existing.data?.model || 'gemini-3.5-flash').slice(0, 100);
      const mode = String(conv.mode || existing.data?.mode || 'general').slice(0, 50);

      if (existing.exists) {
        // Avoid rewriting identical conversations unnecessarily to save quota
        if (
          existing.data?.title === title &&
          existing.data?.model === model &&
          existing.data?.mode === mode
        ) {
          continue;
        }
        const res = await upsertDocWithServerTimeRest(
          projectId,
          databaseId,
          idToken,
          ['conversations', convId],
          { id: convId, userId: uid, title, model, mode },
          { mode: 'update', updateFieldMask: ['title', 'model', 'mode', 'updatedAt'], setUpdatedAt: true }
        );
        if (res.ok) summary.conversationsWritten++;
        else if (res.error) summary.warnings.push(`conv update(${convId}): ${res.error}`);
      } else {
        const res = await upsertDocWithServerTimeRest(
          projectId,
          databaseId,
          idToken,
          ['conversations', convId],
          { id: convId, userId: uid, title, model, mode },
          { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
        );
        if (res.ok) summary.conversationsWritten++;
        else if (res.error) summary.warnings.push(`conv create(${convId}): ${res.error}`);
      }
    }
  }

  // 4. Messages
  if (Array.isArray(payload.messages)) {
    for (const msg of payload.messages) {
      const msgId = String(msg?.id || '').trim();
      const convId = String(msg?.conversationId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(msgId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(convId)) {
        continue;
      }

      if (!knownConvIds.has(convId)) {
        const parentCheck = await getDocRest(projectId, databaseId, idToken, ['conversations', convId]);
        if (!parentCheck.exists) {
          await upsertDocWithServerTimeRest(
            projectId,
            databaseId,
            idToken,
            ['conversations', convId],
            {
              id: convId,
              userId: uid,
              title: String(msg.content || 'Percakapan').slice(0, 80) || 'Percakapan',
              model: String(msg.model || 'gemini-3.5-flash').slice(0, 100),
              mode: String(msg.mode || 'general').slice(0, 50),
            },
            { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
          );
        }
        knownConvIds.add(convId);
      }

      const existingMsg = await getDocRest(projectId, databaseId, idToken, [
        'conversations',
        convId,
        'messages',
        msgId,
      ]);
      if (existingMsg.exists) {
        continue; // Preserve existing immutable turns; only create missing turns during sync
      }

      const role = ['user', 'model', 'system'].includes(msg.role) ? msg.role : 'user';
      const fields: Record<string, any> = {
        id: msgId,
        conversationId: convId,
        userId: uid,
        role,
        content: String(msg.content || '').slice(0, 48000),
      };
      if (typeof msg.model === 'string' && msg.model) fields.model = msg.model.slice(0, 96);
      if (typeof msg.mode === 'string' && msg.mode) fields.mode = msg.mode.slice(0, 48);
      if (typeof msg.imageUri === 'string' && msg.imageUri.length <= 5000) {
        fields.imageUri = msg.imageUri;
      }
      if (typeof msg.thinkingProcess === 'string' && msg.thinkingProcess) {
        fields.thinkingProcess = msg.thinkingProcess.slice(0, 48000);
      }
      if (typeof msg.audioUri === 'string' && msg.audioUri.length <= 48000) {
        fields.audioUri = msg.audioUri;
      }

      const res = await upsertDocWithServerTimeRest(
        projectId,
        databaseId,
        idToken,
        ['conversations', convId, 'messages', msgId],
        fields,
        { mode: 'create', setCreatedAt: true }
      );
      if (res.ok) summary.messagesWritten++;
      else if (res.error) summary.warnings.push(`msg create(${msgId}): ${res.error}`);
    }
  }

  // 5. Library items
  if (Array.isArray(payload.library)) {
    for (const item of payload.library) {
      const itemId = String(item?.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(itemId)) continue;
      const existingLib = await getDocRest(projectId, databaseId, idToken, ['users', uid, 'library', itemId]);
      if (existingLib.exists) continue;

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

      const res = await upsertDocWithServerTimeRest(
        projectId,
        databaseId,
        idToken,
        ['users', uid, 'library', itemId],
        fields,
        { mode: 'create', setCreatedAt: true, setUpdatedAt: true }
      );
      if (res.ok) summary.libraryWritten++;
      else if (res.error) summary.warnings.push(`library create(${itemId}): ${res.error}`);
    }
  }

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

export async function runTwoWayDatabaseSync(options: {
  idToken: string;
  uid: string;
  email?: string;
  direction: 'bidirectional' | 'web-to-android' | 'android-to-web';
  webDatabaseId?: string;
  androidDatabaseId?: string;
  limit?: number;
}) {
  const cfg = resolveSharedDatabaseIds();
  const projectId = cfg.projectId;
  const webDbId = options.webDatabaseId || cfg.webDatabaseId;
  const androidDbId = options.androidDatabaseId || cfg.androidDatabaseId;
  const limitCount = options.limit ?? 20;

  const [webSnap, androidSnap] = await Promise.all([
    pullDatabaseSnapshot(projectId, webDbId, options.idToken, options.uid, {
      limit: limitCount,
      includeMessages: true,
    }),
    webDbId === androidDbId
      ? Promise.resolve(null)
      : pullDatabaseSnapshot(projectId, androidDbId, options.idToken, options.uid, {
          limit: limitCount,
          includeMessages: true,
        }),
  ]);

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
      }
    );
  }

  if (
    androidSnap &&
    androidSnap.reachable &&
    (options.direction === 'android-to-web' || options.direction === 'bidirectional')
  ) {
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
        conversations: androidSnap.conversations,
        messages: flattenMessages(androidSnap.messagesByConversation),
        library: androidSnap.library,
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
  }

  return {
    ok: true,
    direction: options.direction,
    projectId,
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
