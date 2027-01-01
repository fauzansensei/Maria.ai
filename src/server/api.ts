import express, { Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  generateChatResponse,
  generateChatResponseStream,
  generateAiImage,
  generateSpeechAudio,
  uploadMediaFileToGemini,
  generateLiveTurnResponse,
  generateMemorySummarySections,
  extractDeepUserMemories,
} from './gemini.ts';
import { testAndDiscoverConnector } from './connectorsEngine.ts';
import {
  fetchSafeWebPage,
  maybeFetchBrowserContextForChat,
  searchWebViaBrowser,
} from './browserEngine.ts';
import { fetchProxiedImage, searchInformationalVisual } from './visualSearch.ts';
import { parseSkillDocument } from '../lib/skillParser.ts';
import {
  type AuthenticatedRequest,
  createCyberShieldMiddleware,
  createSecurityMiddleware,
  cyberDefense,
  evaluatePromptInjectionGuard,
  extractClientIp,
  getServerGeminiApiKey,
  hashId,
  redactError,
  safeLog,
  verifyUser,
} from './security/index.ts';
import {
  browserFetchSchema,
  browserSearchSchema,
  chatRequestSchema,
  cfImageRequestSchema,
  connectorTestSchema,
  githubImportSchema,
  imageRequestSchema,
  liveTurnRequestSchema,
  liveVisualImageSchema,
  memoryExtractSchema,
  memorySummarySchema,
  syncBridgeSchema,
  syncDeleteSchema,
  syncPushSchema,
  ttsRequestSchema,
  uploadFinalizeSchema,
  visualSearchRequestSchema,
} from './security/schemas.ts';
import {
  CloudflareImageError,
  generateCloudflareFluxImage,
  hasCloudflareCredentials,
} from './cloudflareImage.ts';
import {
  broadcastSyncEvent,
  clearTombstonesAcrossDatabases,
  DEFAULT_ANDROID_DATABASE_ID,
  DEFAULT_RTDB_URL,
  deleteEntitiesAcrossDatabases,
  publishRtdbSyncPulseRest,
  pullDatabaseSnapshot,
  pushSnapshotToDatabase,
  resolveSharedDatabaseIds,
  runTwoWayDatabaseSync,
} from './syncBridge.ts';

export const apiApp = express();
export const apiRouter = express.Router();

apiApp.set('trust proxy', 1);
apiApp.disable('x-powered-by');
apiApp.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const isAllowedMobileOrAppOrigin =
    origin === 'capacitor://localhost' ||
    origin === 'ionic://localhost' ||
    origin === 'https://localhost' ||
    origin === 'http://localhost' ||
    /^https:\/\/localhost:\d+$/.test(origin) ||
    /^http:\/\/localhost:\d+$/.test(origin) ||
    origin === 'https://maria-ai-tau.vercel.app' ||
    /^https:\/\/[a-z0-9-]+\.asia-southeast1\.run\.app$/.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.aistudio\.google\.com$/.test(origin);

  if (isAllowedMobileOrAppOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Upload-Id, X-Chunk-Index, X-Total-Chunks, X-File-Name, X-Mime-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }

  next();
});
apiApp.use(express.json({ limit: '35mb' }));
apiApp.use(express.urlencoded({ extended: true, limit: '35mb' }));
apiApp.use(createCyberShieldMiddleware());

function readPublicFirebaseBridgeConfig() {
  const webCandidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  const androidCandidatePaths = [
    path.resolve(process.cwd(), 'public/assets/aistudio/google-services_8237dfb3.json'),
    path.resolve(process.cwd(), 'google-services.json'),
  ];
  try {
    const baseDir = path.dirname(fileURLToPath(import.meta.url));
    webCandidatePaths.unshift(path.resolve(baseDir, '../../firebase-applet-config.json'));
    androidCandidatePaths.unshift(
      path.resolve(baseDir, '../../public/assets/aistudio/google-services_8237dfb3.json'),
      path.resolve(baseDir, '../../google-services.json')
    );
  } catch {}

  let webCfg: Record<string, any> = {};
  for (const cfgPath of webCandidatePaths) {
    try {
      if (fs.existsSync(cfgPath)) {
        webCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        break;
      }
    } catch {}
  }

  let androidCfg: Record<string, any> = {};
  for (const cfgPath of androidCandidatePaths) {
    try {
      if (fs.existsSync(cfgPath)) {
        androidCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        break;
      }
    } catch {}
  }

  const androidClient = Array.isArray(androidCfg?.client) ? androidCfg.client[0] : null;
  const androidOAuthRaw = Array.isArray(androidClient?.oauth_client) ? androidClient.oauth_client : [];
  const androidOAuthClients = androidOAuthRaw
    .filter((c: any) => c?.client_type === 1 && typeof c?.client_id === 'string')
    .map((c: any) => ({
      clientId: String(c.client_id),
      packageName: String(c?.android_info?.package_name || 'com.aistudio.mariaai.xkzmqr'),
      sha1: String(c?.android_info?.certificate_hash || ''),
    }));
  const fallbackAndroidOAuthClients = [
    {
      clientId: '353643242072-4qbshlf6j3dgt5t5psv336lpgpeaur7f.apps.googleusercontent.com',
      packageName: 'com.aistudio.mariaai.xkzmqr',
      sha1: 'dde6c34e872eef2adfda14c2ed4449a7167d888b',
    },
    {
      clientId: '353643242072-mhjck6i4mqr8d91ds543p3i1i8no524n.apps.googleusercontent.com',
      packageName: 'com.aistudio.mariaai.xkzmqr',
      sha1: 'b391c4a8970852718358bdad6823c695fe4d37c0',
    },
  ];
  const webOAuthFromGoogleServices = androidOAuthRaw.find(
    (c: any) => c?.client_type === 3 && typeof c?.client_id === 'string'
  )?.client_id;

  return {
    connected: true,
    projectId: String(webCfg.projectId || androidCfg?.project_info?.project_id || 'gen-lang-client-0860887544'),
    projectNumber: String(webCfg.messagingSenderId || androidCfg?.project_info?.project_number || '353643242072'),
    webAppId: String(webCfg.appId || '1:353643242072:web:5c3e94d840741645b8e02d'),
    androidPackageName: String(
      androidClient?.client_info?.android_client_info?.package_name || 'com.aistudio.mariaai.xkzmqr'
    ),
    androidAppId: String(
      androidClient?.client_info?.mobilesdk_app_id || '1:353643242072:android:6cb1ad1ca6c3a162b8e02d'
    ),
    firestoreDatabaseId: String(
      webCfg.firestoreDatabaseId || 'ai-studio-a423a3c8-ecfe-4009-8c4d-fb5b0fa54d32'
    ),
    databaseURL: String(
      process.env.FIREBASE_DATABASE_URL ||
        webCfg.databaseURL ||
        androidCfg?.project_info?.firebase_url ||
        DEFAULT_RTDB_URL
    ).replace(/\/+$/, ''),
    authDomain: String(webCfg.authDomain || 'gen-lang-client-0860887544.firebaseapp.com'),
    storageBucket: String(
      webCfg.storageBucket ||
        androidCfg?.project_info?.storage_bucket ||
        'gen-lang-client-0860887544.firebasestorage.app'
    ),
    messagingSenderId: String(
      webCfg.messagingSenderId || androidCfg?.project_info?.project_number || '353643242072'
    ),
    oauthWebClientId: String(
      webCfg.oAuthClientId ||
        webOAuthFromGoogleServices ||
        '353643242072-j8bpn7qtkmokn3isotl3k83hivv58eq2.apps.googleusercontent.com'
    ),
    androidOAuthClients: androidOAuthClients.length > 0 ? androidOAuthClients : fallbackAndroidOAuthClients,
    sha256CertFingerprints: [
      '23:52:CA:D2:92:CF:96:A7:E1:CB:38:29:7B:86:2F:C3:9A:F2:DB:CD:64:18:31:80:C6:56:83:E2:CE:47:B6:C5',
      'A8:19:53:7C:30:40:29:22:30:8A:D6:35:69:88:66:F6:BD:90:6D:AD:71:EB:5F:20:96:A9:CC:A0:85:29:F4:6E',
    ],
    assetLinksPath: '/.well-known/assetlinks.json',
    externalBrowserPaths: [
      '/privacy.html',
      '/privacy',
      '/kebijakan-privasi',
      '/terms.html',
      '/terms',
      '/ketentuan-layanan',
      '/tos',
      '/help.html',
      '/help',
      '/bantuan',
      '/faq',
      '/cookies.html',
      '/cookies',
      '/kebijakan-cookies',
    ],
    auth: {
      provider: 'firebase-google',
      header: 'Authorization: Bearer <firebaseIdToken>',
    },
    firestoreCollections: {
      users: 'users/{userId}',
      library: 'users/{userId}/library/{itemId}',
      settings: 'users/{userId}/sync/settings',
      conversations: 'conversations/{conversationId}',
      messages: 'conversations/{conversationId}/messages/{messageId}',
    },
    rtdbPaths: {
      syncPulse: 'maria_sync/{userId}/pulse',
    },
    androidFirestoreDatabaseId: DEFAULT_ANDROID_DATABASE_ID,
    syncEndpoints: {
      pull: '/api/sync/pull',
      push: '/api/sync/push',
      bridge: '/api/sync/bridge',
      delete: '/api/sync/delete',
      clearTombstones: '/api/sync/tombstones/clear',
      realtimeWs: '/api/sync-ws',
    },
  };
}

// Helper to safely send JSON responses in any middleware context
function sendJson(res: any, statusCode: number, data: any) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function formatValidationError(zodError: any, fallback: string): string {
  const issue = zodError?.issues?.[0];
  if (!issue) return fallback;
  const field = Array.isArray(issue.path) && issue.path.length > 0 ? issue.path.join('.') : '';
  if (issue.code === 'too_big' && issue.maximum) {
    return field
      ? `Ukuran parameter "${field}" melebihi batas maksimal (${issue.maximum}).`
      : `Ukuran data melebihi batas maksimal (${issue.maximum}).`;
  }
  return field ? `${field}: ${issue.message}` : issue.message || fallback;
}

const UPLOAD_ROOT = path.resolve(os.tmpdir(), 'maria_uploads');

function resolveCallerUploadDir(req: AuthenticatedRequest, uploadId: string): string | null {
  const ownerKey = hashId(req.caller?.actorKey || 'anon');
  const ownerRoot = path.resolve(UPLOAD_ROOT, ownerKey);
  const uploadDir = path.resolve(ownerRoot, uploadId);
  if (!ownerRoot.startsWith(UPLOAD_ROOT + path.sep) || !uploadDir.startsWith(ownerRoot + path.sep)) {
    return null;
  }
  return uploadDir;
}

// Health Check
apiRouter.get('/health', (_req: Request, res: Response) => {
  sendJson(res, 200, {
    status: 'ok',
    timestamp: new Date().toISOString(),
    geminiAvailable: Boolean(getServerGeminiApiKey()),
    liveWsSupported: !process.env.VERCEL,
  });
});

// Lightweight Network Latency Probe
apiRouter.head('/ping', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(204).end();
});

apiRouter.get('/ping', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, { ok: true, t: Date.now() });
});

// Unified Android & Web SDK Bridge Configuration
apiRouter.get('/sdk/bridge-config', async (req: Request, res: Response) => {
  const verified = await verifyUser(req.headers.authorization);
  res.setHeader('Cache-Control', verified ? 'no-store' : 'public, max-age=300');
  sendJson(res, 200, {
    ...readPublicFirebaseBridgeConfig(),
    ...(verified ? { caller: { verified: true, uid: verified.uid } } : {}),
  });
});

// Anonymized Adaptive Cyber Defense Status Telemetry (Read-Only)
apiRouter.get('/security/defense-status', createSecurityMiddleware('read'), (_req: AuthenticatedRequest, res: Response) => {
  sendJson(res, 200, {
    ok: true,
    ...cyberDefense.getStatusSnapshot(),
  });
});

// Shared Backend HTTPS API: Pull user data snapshot (Web DB or specified DB -> Client/Android)
apiRouter.get('/sync/pull', createSecurityMiddleware('chat', { requireAuth: true }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.caller?.uid;
    const rawAuth = req.headers.authorization || '';
    const idToken = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
    if (!uid || !idToken) {
      sendJson(res, 401, { ok: false, error: 'Token autentikasi Firebase diperlukan.' });
      return;
    }

    const dbConfig = resolveSharedDatabaseIds();
    const rawDb = typeof req.query.databaseId === 'string' ? req.query.databaseId.trim() : '';
    const databaseId =
      rawDb && /^[a-zA-Z0-9_()\-]{1,128}$/.test(rawDb) ? rawDb : dbConfig.webDatabaseId;
    const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 25));
    const includeMessages = req.query.includeMessages !== 'false';

    const snapshot = await pullDatabaseSnapshot(dbConfig.projectId, databaseId, idToken, uid, {
      limit,
      includeMessages,
    });
    sendJson(res, 200, { ok: true, uid, ...snapshot });
  } catch (err: any) {
    sendJson(res, 500, {
      ok: false,
      error: redactError(err, 'Gagal mengambil snapshot sinkronisasi.'),
    });
  }
});

// Shared Backend HTTPS API: Push data from Android SDK or Website SDK into Shared Database
apiRouter.post('/sync/push', createSecurityMiddleware('chat', { requireAuth: true }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.caller?.uid;
    const rawAuth = req.headers.authorization || '';
    const idToken = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
    if (!uid || !idToken) {
      sendJson(res, 401, { ok: false, error: 'Token autentikasi Firebase diperlukan.' });
      return;
    }

    const parsed = syncPushSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, {
        ok: false,
        error: formatValidationError(parsed.error, 'Payload sinkronisasi tidak valid.'),
      });
      return;
    }

    const dbConfig = resolveSharedDatabaseIds();
    const targetDatabaseId = parsed.data.targetDatabaseId || dbConfig.webDatabaseId;

    const summary = await pushSnapshotToDatabase(
      dbConfig.projectId,
      targetDatabaseId,
      idToken,
      uid,
      req.caller?.email,
      {
        source: parsed.data.source,
        profile: parsed.data.profile,
        settings: parsed.data.settings,
        conversations: parsed.data.conversations,
        messages: parsed.data.messages,
        library: parsed.data.library,
      }
    );

    const scopes: string[] = [];
    if (summary.profileUpdated) scopes.push('profile');
    if (summary.settingsUpdated) scopes.push('settings');
    if (summary.conversationsWritten > 0) scopes.push('conversations');
    if (summary.messagesWritten > 0) scopes.push('messages');
    if (summary.libraryWritten > 0) scopes.push('library');

    if (scopes.length > 0) {
      broadcastSyncEvent(uid, {
        source: parsed.data.source,
        direction: 'push',
        scopes,
        summary: {
          conversations: summary.conversationsWritten,
          messages: summary.messagesWritten,
          library: summary.libraryWritten,
        },
      });
      publishRtdbSyncPulseRest(dbConfig.databaseURL, idToken, uid, {
        source: parsed.data.source,
        direction: 'push',
        scopes,
      }).catch(() => {});
    }

    sendJson(res, 200, {
      ok: true,
      uid,
      targetDatabaseId,
      ...summary,
    });
  } catch (err: any) {
    sendJson(res, 500, {
      ok: false,
      error: redactError(err, 'Gagal mengirim data sinkronisasi.'),
    });
  }
});

// Shared Backend Two-Way Database Bridge: Website DB <-> Android DB
apiRouter.post('/sync/bridge', createSecurityMiddleware('chat', { requireAuth: true }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.caller?.uid;
    const rawAuth = req.headers.authorization || '';
    const idToken = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
    if (!uid || !idToken) {
      sendJson(res, 401, { ok: false, error: 'Token autentikasi Firebase diperlukan.' });
      return;
    }

    const parsed = syncBridgeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, {
        ok: false,
        error: formatValidationError(parsed.error, 'Parameter bridge sinkronisasi tidak valid.'),
      });
      return;
    }

    const result = await runTwoWayDatabaseSync({
      idToken,
      uid,
      email: req.caller?.email,
      direction: parsed.data.direction,
      webDatabaseId: parsed.data.webDatabaseId,
      androidDatabaseId: parsed.data.androidDatabaseId,
      conversationId: parsed.data.conversationId,
      limit: parsed.data.limit,
    });

    sendJson(res, 200, result);
  } catch (err: any) {
    sendJson(res, 500, {
      ok: false,
      error: redactError(err, 'Gagal menyinkronkan database lintas platform.'),
    });
  }
});

// Shared Backend HTTPS API: Delete conversations/messages/library items across both Web DB & Android DB + record tombstones
apiRouter.post('/sync/delete', createSecurityMiddleware('chat', { requireAuth: true }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.caller?.uid;
    const rawAuth = req.headers.authorization || '';
    const idToken = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
    if (!uid || !idToken) {
      sendJson(res, 401, { ok: false, error: 'Token autentikasi Firebase diperlukan.' });
      return;
    }

    const parsed = syncDeleteSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, {
        ok: false,
        error: formatValidationError(parsed.error, 'Payload penghapusan sinkronisasi tidak valid.'),
      });
      return;
    }

    const result = await deleteEntitiesAcrossDatabases({
      idToken,
      uid,
      source: parsed.data.source,
      conversations: parsed.data.conversations,
      messages: parsed.data.messages,
      library: parsed.data.library,
    });

    sendJson(res, 200, { ok: true, uid, ...result });
  } catch (err: any) {
    sendJson(res, 500, {
      ok: false,
      error: redactError(err, 'Gagal menyinkronkan penghapusan data.'),
    });
  }
});

// Shared Backend HTTPS API: Clear deletion tombstones when explicitly restoring an archived conversation
apiRouter.post('/sync/tombstones/clear', createSecurityMiddleware('chat', { requireAuth: true }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.caller?.uid;
    const rawAuth = req.headers.authorization || '';
    const idToken = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
    if (!uid || !idToken) {
      sendJson(res, 401, { ok: false, error: 'Token autentikasi Firebase diperlukan.' });
      return;
    }

    const parsed = syncDeleteSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, {
        ok: false,
        error: formatValidationError(parsed.error, 'Payload pemulihan tombstone tidak valid.'),
      });
      return;
    }

    await clearTombstonesAcrossDatabases({
      idToken,
      uid,
      conversations: parsed.data.conversations,
      messages: parsed.data.messages,
      library: parsed.data.library,
    });

    sendJson(res, 200, { ok: true, uid });
  } catch (err: any) {
    sendJson(res, 500, {
      ok: false,
      error: redactError(err, 'Gagal membersihkan tombstone pemulihan.'),
    });
  }
});

// Test & Discover Remote MCP / REST Connector Endpoint
apiRouter.post('/connectors/test', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = connectorTestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, {
        ok: false,
        message: parsed.error.issues[0]?.message || 'URL endpoint konektor wajib diisi.',
      });
      return;
    }

    const result = await testAndDiscoverConnector(parsed.data);
    safeLog('connector_test', req.caller?.actorKey || 'anon', { ok: result.ok, mode: result.mode });
    sendJson(res, result.ok ? 200 : 400, result);
  } catch (err: any) {
    const cleanMsg = redactError(err, 'Gagal menguji koneksi endpoint.');
    if (/privat|lokal|diblokir|protokol|kredensial/i.test(cleanMsg)) {
      cyberDefense.recordIncident({
        ip: extractClientIp(req),
        actorKey: req.caller?.actorKey,
        category: 'ssrf_probe',
        severity: 22,
        blocked: true,
        path: req.path,
        evidenceToken: 'connector_ssrf_probe',
      });
    }
    safeLog('connector_test_error', req.caller?.actorKey || 'anon', { err: cleanMsg }, 'warn');
    sendJson(res, 400, {
      ok: false,
      mode: 'rest',
      latencyMs: 0,
      tools: [],
      message: cleanMsg,
    });
  }
});

// Chunked Raw Binary Media Upload -> Gemini Files API (Fixes 413 / Failed to fetch for large videos)
apiRouter.post(
  '/upload-media/chunk',
  createSecurityMiddleware('upload_chunk'),
  express.raw({ type: 'application/octet-stream', limit: '15mb' }),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uploadId = String(req.query.uploadId || '');
      const chunkIndex = Number(req.query.chunkIndex);
      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(uploadId) || !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 500) {
        sendJson(res, 400, { error: 'Parameter uploadId atau chunkIndex tidak valid.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        sendJson(res, 400, { error: 'Data biner chunk kosong.' });
        return;
      }

      const uploadDir = resolveCallerUploadDir(req, uploadId);
      if (!uploadDir) {
        sendJson(res, 400, { error: 'Direktori upload tidak valid.' });
        return;
      }
      await fs.promises.mkdir(uploadDir, { recursive: true });
      const chunkPath = path.resolve(uploadDir, `chunk_${chunkIndex}.bin`);
      await fs.promises.writeFile(chunkPath, req.body);

      sendJson(res, 200, { ok: true, chunkIndex, bytes: req.body.length });
    } catch (err: any) {
      safeLog('media_chunk_error', req.caller?.actorKey || 'anon', { err: redactError(err) }, 'error');
      sendJson(res, 500, { error: redactError(err, 'Gagal menyimpan chunk video.') });
    }
  }
);

apiRouter.post('/upload-media/finalize', createSecurityMiddleware('media'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = uploadFinalizeSchema.safeParse(req.body || {});
  if (!parsed.success) {
    sendJson(res, 400, { error: parsed.error.issues[0]?.message || 'Parameter finalize upload tidak valid.' });
    return;
  }

  const { uploadId, totalChunks } = parsed.data;
  const safeBaseName = path.basename(parsed.data.fileName).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || 'video.mp4';
  const rawMime = parsed.data.mimeType.split(';')[0].trim().toLowerCase();

  // Block unsafe executable or active web-script extensions
  const isBlockedExt = /\.(exe|bat|cmd|sh|php|phtml|phar|jsp|jspx|asp|aspx|msi|dll|vbs|vbe|ps1|html|htm|xhtml|svg|cgi)$/i.test(
    safeBaseName
  );
  if (isBlockedExt) {
    cyberDefense.recordIncident({
      ip: extractClientIp(req),
      actorKey: req.caller?.actorKey,
      category: 'scanner_probe',
      severity: 25,
      blocked: true,
      path: req.path,
      evidenceToken: `blocked_ext:${path.extname(safeBaseName).toLowerCase()}`,
    });
    sendJson(res, 403, { error: 'Jenis berkas ini tidak didukung untuk diunggah.' });
    return;
  }

  const uploadDir = resolveCallerUploadDir(req, uploadId);
  if (!uploadDir) {
    sendJson(res, 400, { error: 'Direktori upload tidak valid.' });
    return;
  }
  const assembledPath = path.resolve(uploadDir, `assembled_${Date.now()}_${safeBaseName}`);

  try {
    const writeStream = fs.createWriteStream(assembledPath);
    for (let i = 0; i < totalChunks; i++) {
      const chunkPath = path.resolve(uploadDir, `chunk_${i}.bin`);
      if (!fs.existsSync(chunkPath)) {
        writeStream.close();
        sendJson(res, 400, { error: `Chunk ${i} tidak ditemukan.` });
        return;
      }
      const data = await fs.promises.readFile(chunkPath);
      await new Promise<void>((resolve, reject) => {
        if (!writeStream.write(data)) {
          writeStream.once('drain', resolve);
        } else {
          resolve();
        }
        writeStream.once('error', reject);
      });
    }
    await new Promise<void>((resolve, reject) => {
      writeStream.end(() => resolve());
      writeStream.once('error', reject);
    });

    const uploaded = await uploadMediaFileToGemini(assembledPath, rawMime || 'video/mp4', safeBaseName);
    safeLog('media_upload_finalized', req.caller?.actorKey || 'anon', { totalChunks, mimeType: rawMime });
    sendJson(res, 200, uploaded);
  } catch (err: any) {
    safeLog('media_finalize_error', req.caller?.actorKey || 'anon', { err: redactError(err) }, 'error');
    sendJson(res, 500, { error: redactError(err, 'Gagal mengunggah video ke Gemini Files API.') });
  } finally {
    fs.promises.rm(uploadDir, { recursive: true, force: true }).catch(() => {});
  }
});

// Real-time Chat Streaming via Server-Sent Events (SSE)
apiRouter.post('/chat-stream', createSecurityMiddleware('chat'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = chatRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: formatValidationError(parsed.error, 'Permintaan chat tidak valid.') });
      return;
    }

    const {
      messages,
      mode,
      systemInstruction,
      location,
      webSearch,
      allowEmojis,
      deviceTime,
      userMemories,
      userName,
      activeConnectors,
      autonomousMode,
      networkMode,
      planTier,
      thinkingEffort,
    } = parsed.data;

    const lastUserText = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const guardRes = evaluatePromptInjectionGuard(req, lastUserText);
    if (guardRes.blocked) {
      sendJson(res, 400, { error: 'Permintaan ditolak oleh filter keamanan.' });
      return;
    }

    safeLog('chat_stream_start', req.caller?.actorKey || 'anon', {
      mode: mode || 'search',
      turns: messages.length,
    });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }
    res.write(': stream-open\n\n');

    // Auto-read public URL pasted in the latest user turn inside untrusted user-message delimiters (never in systemInstruction)
    let enrichedMessages: any[] = messages as any[];
    if (webSearch !== false) {
      const browserContext = await maybeFetchBrowserContextForChat(lastUserText, {
        location,
        timeZone: deviceTime?.timeZone,
        mode,
      });
      if (browserContext) {
        enrichedMessages = messages.map((m, idx) => {
          if (idx === messages.length - 1 && m.role === 'user') {
            return { ...m, content: `${m.content}${browserContext}` };
          }
          return m;
        });
      }
    }

    let tokensSent = 0;
    try {
      const stream = generateChatResponseStream({
        messages: enrichedMessages as any,
        mode,
        systemInstruction,
        location,
        webSearch: webSearch !== false,
        allowEmojis: Boolean(allowEmojis),
        deviceTime,
        userMemories,
        userName,
        activeConnectors: (activeConnectors || []) as any,
        autonomousMode: Boolean(autonomousMode),
        networkMode,
        planTier,
        thinkingEffort,
      });

      for await (const chunk of stream) {
        if (chunk && chunk.text) {
          tokensSent++;
        }
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (streamErr: any) {
      const streamErrMsg = redactError(streamErr, '');
      const isStreamQuota =
        streamErrMsg.includes('429') ||
        streamErrMsg.includes('RESOURCE_EXHAUSTED') ||
        streamErrMsg.includes('quota') ||
        streamErrMsg.includes('kuota');

      if (tokensSent > 0) {
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      } else if (isStreamQuota) {
        const quotaReply =
          'Mohon maaf, saat ini batas kuota Gemini API (429) pada kunci gratis Anda sedang mencapai batas sementara dari Google. Kuota otomatis pulih secara berkala, atau Anda dapat memilih API key berbayar di panel Settings > Secrets untuk kapasitas kuota lebih tinggi.';
        res.write(`data: ${JSON.stringify({ type: 'chunk', text: quotaReply, model: 'system-notice' })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'done', model: 'system-notice' })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      } else {
        try {
          const fallbackRes = await generateChatResponse({
            messages: enrichedMessages as any,
            mode,
            systemInstruction,
            location,
            withVoice: false,
            webSearch: webSearch !== false,
            allowEmojis: Boolean(allowEmojis),
            deviceTime,
            userMemories,
            userName,
            activeConnectors: (activeConnectors || []) as any,
            autonomousMode: Boolean(autonomousMode),
            networkMode,
            planTier,
          });

          if (fallbackRes.text) {
            res.write(`data: ${JSON.stringify({ type: 'chunk', text: fallbackRes.text, model: fallbackRes.model })}\n\n`);
          }
          res.write(`data: ${JSON.stringify({ type: 'done', model: fallbackRes.model, groundingLinks: fallbackRes.groundingLinks, groundingSupports: (fallbackRes as any).groundingSupports })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        } catch (fbErr: any) {
          const errMsg = redactError(fbErr, streamErrMsg);
          if (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('quota') || errMsg.includes('kuota')) {
            const quotaReply =
              'Mohon maaf, saat ini batas kuota Gemini API (429) pada kunci gratis Anda sedang mencapai batas sementara dari Google. Kuota otomatis pulih secara berkala, atau Anda dapat memilih API key berbayar di panel Settings > Secrets untuk kapasitas kuota lebih tinggi.';
            res.write(`data: ${JSON.stringify({ type: 'chunk', text: quotaReply, model: 'system-notice' })}\n\n`);
            res.write(`data: ${JSON.stringify({ type: 'done', model: 'system-notice' })}\n\n`);
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          }
          res.write(`data: ${JSON.stringify({ type: 'error', error: errMsg || 'Gagal memproses stream.' })}\n\n`);
          res.end();
        }
      }
    }
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal memproses stream AI.');
    safeLog('chat_stream_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    if (!res.headersSent) {
      sendJson(res, 500, { error: cleanErr });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: cleanErr })}\n\n`);
      res.end();
    }
  }
});

// Chat Completion (Standard Fallback)
apiRouter.post('/chat', createSecurityMiddleware('chat'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = chatRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: formatValidationError(parsed.error, 'Permintaan chat tidak valid.') });
      return;
    }

    const {
      messages,
      mode,
      systemInstruction,
      location,
      withVoice,
      voiceName,
      personaId,
      webSearch,
      allowEmojis,
      deviceTime,
      userMemories,
      userName,
      activeConnectors,
      autonomousMode,
      networkMode,
      planTier,
      thinkingEffort,
    } = parsed.data;

    const lastUserText = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const guardRes = evaluatePromptInjectionGuard(req, lastUserText);
    if (guardRes.blocked) {
      sendJson(res, 400, { error: 'Permintaan ditolak oleh filter keamanan.' });
      return;
    }

    safeLog('chat_completion', req.caller?.actorKey || 'anon', {
      mode: mode || 'search',
      turns: messages.length,
    });

    let enrichedMessages: any[] = messages as any[];
    if (webSearch !== false) {
      const browserContext = await maybeFetchBrowserContextForChat(lastUserText, {
        location,
        timeZone: deviceTime?.timeZone,
        mode,
      });
      if (browserContext) {
        enrichedMessages = messages.map((m, idx) => {
          if (idx === messages.length - 1 && m.role === 'user') {
            return { ...m, content: `${m.content}${browserContext}` };
          }
          return m;
        });
      }
    }

    const result = await generateChatResponse({
      messages: enrichedMessages as any,
      mode,
      systemInstruction,
      location,
      withVoice: Boolean(withVoice),
      voiceName,
      personaId,
      webSearch: webSearch !== false,
      allowEmojis: Boolean(allowEmojis),
      deviceTime,
      userMemories,
      userName,
      activeConnectors: (activeConnectors || []) as any,
      autonomousMode: Boolean(autonomousMode),
      networkMode,
      planTier,
      thinkingEffort,
    });

    sendJson(res, 200, result);
  } catch (error: any) {
    const rawMsg = redactError(error, '');
    if (
      rawMsg.includes('429') ||
      rawMsg.includes('quota') ||
      rawMsg.includes('kuota') ||
      rawMsg.includes('RESOURCE_EXHAUSTED')
    ) {
      sendJson(res, 200, {
        text: 'Mohon maaf, saat ini batas kuota Gemini API (429) pada kunci gratis Anda sedang mencapai batas sementara dari Google. Kuota otomatis pulih secara berkala, atau Anda dapat memilih API key berbayar di panel Settings > Secrets untuk kapasitas kuota lebih tinggi.',
        model: 'system-notice',
      });
      return;
    }
    let cleanMsg = rawMsg || 'Terjadi kesalahan saat memproses jawaban AI.';
    if (rawMsg.includes('503') || rawMsg.includes('high demand') || rawMsg.includes('UNAVAILABLE')) {
      cleanMsg = 'Server AI Google sedang mengalami lonjakan permintaan (503). Sistem sedang mengalihkan ke model cadangan, silakan coba kirim ulang.';
    } else {
      safeLog('chat_error', req.caller?.actorKey || 'anon', { err: cleanMsg }, 'error');
    }
    sendJson(res, 500, {
      error: cleanMsg,
    });
  }
});

// Cloudflare Workers AI Flux 1 Schnell Image Generation (daily per-user quota)
apiRouter.post('/image', createSecurityMiddleware('media'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.caller?.authenticated || !req.caller.uid) {
      sendJson(res, 401, { error: 'Login dulu untuk membuat gambar' });
      return;
    }

    const parsed = cfImageRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: parsed.error.issues[0]?.message || 'Prompt kosong' });
      return;
    }

    safeLog('cf_image_request', req.caller.actorKey, { steps: parsed.data.steps ?? 4 });
    const result = await generateCloudflareFluxImage({
      uid: req.caller.uid,
      prompt: parsed.data.prompt,
      steps: parsed.data.steps,
    });

    sendJson(res, 200, {
      image: result.image,
      model: result.model,
      used: result.used,
      remaining: result.remaining,
      limit: result.limit,
    });
  } catch (error: unknown) {
    if (error instanceof CloudflareImageError) {
      safeLog('cf_image_error', req.caller?.actorKey || 'anon', { code: error.code, status: error.status }, error.status >= 500 ? 'error' : 'warn');
      sendJson(res, error.status, { error: error.message });
      return;
    }
    const cleanErr = redactError(error, 'Server bermasalah');
    safeLog('cf_image_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: 'Server bermasalah' });
  }
});

apiRouter.all('/image', (_req: Request, res: Response) => {
  res.setHeader('Allow', 'POST');
  res.status(405).end();
});

// Image Generation & Editing (Gemini Nano Banana 2.1, Cloudflare Flux Schnell & Free Trial Engine)
apiRouter.post(['/generate-image', '/edit-image'], createSecurityMiddleware('media'), async (req: AuthenticatedRequest, res: Response) => {
  let cfFallbackHint = '';
  try {
    const parsed = imageRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: parsed.error.issues[0]?.message || 'Prompt atau instruksi gambar wajib diisi.' });
      return;
    }

    safeLog('image_request', req.caller?.actorKey || 'anon', { engine: parsed.data.engine || 'auto' });

    if (parsed.data.engine === 'cf-flux') {
      if (!req.caller?.authenticated || !req.caller.uid) {
        sendJson(res, 401, { error: 'Login dulu untuk membuat gambar' });
        return;
      }
      const cfResult = await generateCloudflareFluxImage({
        uid: req.caller.uid,
        prompt: parsed.data.prompt,
        steps: 4,
      });
      sendJson(res, 200, {
        imageUrl: cfResult.image,
        model: cfResult.model,
        notice: `Dihasilkan via Cloudflare Workers AI Flux Schnell (sisa kuota hari ini: ${cfResult.remaining}/${cfResult.limit}).`,
        remaining: cfResult.remaining,
        limit: cfResult.limit,
      });
      return;
    }

    const shouldTryCloudflare = !parsed.data.engine || parsed.data.engine === 'auto' || parsed.data.engine === 'free';
    if (
      shouldTryCloudflare &&
      !parsed.data.baseImage &&
      req.caller?.authenticated &&
      req.caller.uid &&
      hasCloudflareCredentials()
    ) {
      try {
        const cfResult = await generateCloudflareFluxImage({
          uid: req.caller.uid,
          prompt: parsed.data.prompt,
          steps: 4,
        });
        sendJson(res, 200, {
          imageUrl: cfResult.image,
          model: cfResult.model,
          notice: `Dihasilkan via Cloudflare Workers AI Flux Schnell (sisa kuota hari ini: ${cfResult.remaining}/${cfResult.limit}).`,
          remaining: cfResult.remaining,
          limit: cfResult.limit,
        });
        return;
      } catch (cfErr) {
        if (cfErr instanceof CloudflareImageError && cfErr.code === 'daily_quota_exceeded') {
          cfFallbackHint = 'Kuota Cloudflare Flux harian habis.';
          safeLog('cf_image_auto_quota_fallback', req.caller.actorKey, { status: cfErr.status }, 'warn');
        } else {
          cfFallbackHint = 'Cloudflare Flux gagal diakses, periksa CF_ACCOUNT_ID / CF_API_TOKEN.';
          safeLog('cf_image_auto_fallback', req.caller.actorKey, { err: redactError(cfErr, 'cf_error') }, 'warn');
        }
      }
    }

    const result = await generateAiImage(parsed.data);

    sendJson(res, 200, result);
  } catch (error: any) {
    if (error instanceof CloudflareImageError) {
      safeLog('image_error', req.caller?.actorKey || 'anon', { code: error.code, status: error.status }, error.status >= 500 ? 'error' : 'warn');
      sendJson(res, error.status, { error: error.message });
      return;
    }
    const cleanErr = redactError(error, 'Gagal memproses gambar.');
    const isPollinations402 = cleanErr.includes('HTTP 402') || cleanErr.includes('berbayar (402)');
    if (isPollinations402) {
      safeLog('image_upstream_402', req.caller?.actorKey || 'anon', { err: cleanErr }, 'warn');
      sendJson(res, 402, {
        error: cfFallbackHint
          ? `${cfFallbackHint} Engine cadangan (Pollinations) kini berbayar (HTTP 402).`
          : hasCloudflareCredentials()
          ? 'Engine Pollinations kini berbayar (HTTP 402). Pilih Flux Schnell (CF) dan pastikan sudah login.'
          : 'Engine Pollinations kini berbayar (HTTP 402), dan CF_ACCOUNT_ID / CF_API_TOKEN belum disetel di environment server ini.',
      });
      return;
    }
    const isUpstreamUnavailable =
      cleanErr.includes('HTTP 503') ||
      cleanErr.includes('HTTP 502') ||
      cleanErr.includes('HTTP 504') ||
      cleanErr.includes('HTTP error: 503') ||
      cleanErr.includes('HTTP error: 502') ||
      cleanErr.includes('HTTP error: 504') ||
      cleanErr.includes('HTTP 429');
    if (isUpstreamUnavailable) {
      const statusCode = cleanErr.includes('429') ? 429 : 503;
      safeLog('image_upstream_unavailable', req.caller?.actorKey || 'anon', { status: statusCode, err: cleanErr }, 'warn');
      sendJson(res, statusCode, {
        error: cfFallbackHint
          ? `${cfFallbackHint} Layanan gambar cadangan juga sedang sibuk sementara (HTTP ${statusCode}).`
          : hasCloudflareCredentials()
          ? `Layanan gambar cadangan sedang sibuk sementara (HTTP ${statusCode}). Pastikan login aktif dan coba pilih Flux Schnell (CF) beberapa saat lagi.`
          : `Layanan gambar cadangan (Pollinations) sedang sibuk sementara (HTTP ${statusCode}), dan CF_ACCOUNT_ID / CF_API_TOKEN belum disetel di server ini.`,
      });
      return;
    }
    safeLog('image_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: cleanErr });
  }
});

// Informational Visual & Diagram Search (for inline source/concept illustrations in chat)
apiRouter.post('/visual-search', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = visualSearchRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: parsed.error.issues[0]?.message || 'Query visual wajib diisi.' });
      return;
    }

    const result = await searchInformationalVisual({
      query: parsed.data.query,
      type: parsed.data.type === 'diagram' ? 'diagram' : 'photo',
      caption: parsed.data.caption,
      sourceHint: parsed.data.sourceHint,
      sourceUrls: parsed.data.sourceUrls,
    });

    sendJson(res, 200, result);
  } catch (error: any) {
    sendJson(res, 500, {
      error: redactError(error, 'Gagal mencari gambar informasi.'),
    });
  }
});

// SSRF-Safe Image Proxy for verified informational visuals
apiRouter.get('/image-proxy', createSecurityMiddleware('read'), async (req: Request, res: Response) => {
  try {
    const targetUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!targetUrl || targetUrl.length > 2048) {
      res.status(400).send('Missing or invalid url');
      return;
    }
    const { buffer, contentType } = await fetchProxiedImage(targetUrl);
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch {
    res.status(404).send('Image unavailable');
  }
});

// Text-to-Speech (TTS)
apiRouter.post('/tts', createSecurityMiddleware('media'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = ttsRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: parsed.error.issues[0]?.message || 'Teks untuk suara wajib diisi.' });
      return;
    }

    const result = await generateSpeechAudio(
      parsed.data.text,
      parsed.data.voiceName,
      parsed.data.personaId,
      parsed.data.model
    );
    sendJson(res, 200, result);
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal memproses suara AI.');
    safeLog('tts_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: cleanErr });
  }
});

// Serverless HTTP Turn-Based Live Voice & Vision Endpoint (Vercel Fallback when WS upgrade is unavailable)
apiRouter.post('/live-turn', createSecurityMiddleware('chat'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = liveTurnRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, {
        error: formatValidationError(parsed.error, 'Input suara, visual, atau teks wajib disertakan.'),
      });
      return;
    }

    safeLog('live_turn', req.caller?.actorKey || 'anon', {
      hasAudio: Boolean(parsed.data.audioBase64),
      hasImage: Boolean(parsed.data.imageBase64),
    });

    const result = await generateLiveTurnResponse({
      ...parsed.data,
      liveTranslation: Boolean(parsed.data.liveTranslation),
    });

    sendJson(res, 200, result);
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal memproses percakapan Maria Live.');
    safeLog('live_turn_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: cleanErr });
  }
});

// On-demand visual illustration endpoint for Maria Live Visual Board
apiRouter.post('/live-visual-image', createSecurityMiddleware('media'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = liveVisualImageSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: 'Parameter topik visual tidak valid.' });
      return;
    }
    const { title, formula, summary } = parsed.data;
    const topic = String(title || summary || '').trim();
    if (!topic) {
      sendJson(res, 400, { error: 'Topik visual wajib diisi.' });
      return;
    }
    const prompt = `Clean educational whiteboard diagram and visual illustration explaining "${topic}"${
      formula ? `, featuring key formula "${String(formula)}"` : ''
    }${
      summary ? `. Context: ${String(summary).slice(0, 260)}` : ''
    }. Crisp modern vector infographic aesthetic, clear geometric callouts, legible structure, bright studio lighting.`;

    const result = await generateAiImage({
      prompt,
      aspectRatio: '16:9',
      engine: 'auto',
    });

    sendJson(res, 200, {
      imageUrl: result.imageUrl,
      model: result.model,
      notice: result.notice,
    });
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal membuat ilustrasi visual Maria Live.');
    safeLog('live_visual_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: cleanErr });
  }
});

// Science Quick-Lookup (UniProt, PDB, PubMed)
apiRouter.get('/science/lookup', createSecurityMiddleware('read'), async (req: AuthenticatedRequest, res: Response) => {
  const rawQuery = req.query.query;
  const type = typeof req.query.type === 'string' ? req.query.type : 'uniprot';

  if (!rawQuery || typeof rawQuery !== 'string' || rawQuery.trim().length > 200) {
    sendJson(res, 400, { error: 'Query sains tidak valid atau terlalu panjang.' });
    return;
  }
  const query = rawQuery.trim();

  try {
    if (type === 'uniprot') {
      const uniprotRes = await fetch(
        `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(query)}&size=3&format=json`
      );
      if (uniprotRes.ok) {
        const data = await uniprotRes.json();
        const results = (data.results || []).map((item: any) => ({
          accession: item.primaryAccession,
          gene: item.genes?.[0]?.geneName?.value || 'N/A',
          proteinName: item.proteinDescription?.recommendedName?.fullName?.value || item.uniProtkbId,
          organism: item.organism?.scientificName || 'N/A',
          length: item.sequence?.length,
          alphaFoldUrl: `https://alphafold.ebi.ac.uk/entry/${item.primaryAccession}`,
        }));
        sendJson(res, 200, { type: 'uniprot', results });
        return;
      }
    } else if (type === 'pdb') {
      const pdbRes = await fetch(
        `https://data.rcsb.org/rest/v1/core/entry/${encodeURIComponent(query.toUpperCase())}`
      );
      if (pdbRes.ok) {
        const data = await pdbRes.json();
        sendJson(res, 200, {
          type: 'pdb',
          results: [
            {
              pdbId: data.rcsb_id,
              title: data.struct?.title,
              method: data.exptl?.[0]?.method,
              resolution: data.rcsb_entry_info?.resolution_combined?.[0],
              depositDate: data.rcsb_accession_info?.deposit_date,
              link: `https://www.rcsb.org/structure/${data.rcsb_id}`,
            },
          ],
        });
        return;
      }
    } else if (type === 'pubmed') {
      const esearchRes = await fetch(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmode=json&retmax=3`
      );
      if (esearchRes.ok) {
        const data = await esearchRes.json();
        const idList: string[] = data.esearchresult?.idlist || [];
        if (idList.length > 0) {
          const esummaryRes = await fetch(
            `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${idList.join(',')}&retmode=json`
          );
          if (esummaryRes.ok) {
            const sumData = await esummaryRes.json();
            const results = idList.map((id) => {
              const item = sumData.result?.[id];
              return {
                pmid: id,
                title: item?.title,
                source: item?.source,
                pubdate: item?.pubdate,
                link: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
              };
            });
            sendJson(res, 200, { type: 'pubmed', results });
            return;
          }
        }
      }
    }

    sendJson(res, 200, { results: [] });
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal mencari data sains.');
    safeLog('science_lookup_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: cleanErr });
  }
});

// Built-in Maria Browser: Safe Web Page Reader
apiRouter.post('/browser/fetch', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = browserFetchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: formatValidationError(parsed.error, 'Alamat URL tidak valid.') });
      return;
    }
    const page = await fetchSafeWebPage(parsed.data.url);
    safeLog('browser_fetch', req.caller?.actorKey || 'anon', {
      domain: page.domain,
      status: page.status,
      blocks: page.blocks.length,
    });
    sendJson(res, 200, page);
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal membuka halaman web di browser bawaan.');
    const lower = cleanErr.toLowerCase();
    const isBlockedOrInvalid =
      lower.includes('tidak diizinkan') ||
      lower.includes('diblokir') ||
      lower.includes('tidak valid') ||
      lower.includes('tidak didukung') ||
      lower.includes('dns publik');
    const isTimeout = lower.includes('abort') || lower.includes('timeout');
    const status = isBlockedOrInvalid ? 400 : isTimeout ? 504 : 502;
    safeLog('browser_fetch_error', req.caller?.actorKey || 'anon', { err: cleanErr, status }, isBlockedOrInvalid ? 'warn' : 'error');
    sendJson(res, status, { error: cleanErr });
  }
});

// Built-in Maria Browser: Live Web Search (Google Search Grounding)
apiRouter.post('/browser/search', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = browserSearchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: formatValidationError(parsed.error, 'Kata kunci pencarian tidak valid.') });
      return;
    }
    const result = await searchWebViaBrowser(parsed.data.query);
    safeLog('browser_search', req.caller?.actorKey || 'anon', {
      results: result.results.length,
    });
    sendJson(res, 200, result);
  } catch (error: any) {
    const rawErr = redactError(error, 'Gagal mencari informasi lewat browser bawaan.');
    const isQuota =
      rawErr.includes('429') ||
      rawErr.toLowerCase().includes('quota') ||
      rawErr.includes('RESOURCE_EXHAUSTED');
    const cleanErr =
      isQuota && rawErr.trim().startsWith('{')
        ? 'Batas kuota pencarian AI (429) sedang penuh sementara. Silakan coba lagi sebentar atau buka alamat situs langsung.'
        : rawErr;
    const status = isQuota ? 429 : 502;
    safeLog('browser_search_error', req.caller?.actorKey || 'anon', { err: cleanErr, status }, 'warn');
    sendJson(res, status, { error: cleanErr });
  }
});

// Synthesize Structured Memory Summary ("Ringkasan memori")
apiRouter.post('/memory-summary', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = memorySummarySchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: 'Payload ringkasan memori tidak valid.' });
      return;
    }

    const result = await generateMemorySummarySections(parsed.data);

    sendJson(res, 200, result);
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal menyusun ringkasan memori.');
    safeLog('memory_summary_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, { error: cleanErr });
  }
});

// Deep AI Memory Extraction from user conversation turns
apiRouter.post('/memory-extract', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = memoryExtractSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: 'Payload ekstraksi memori tidak valid.' });
      return;
    }

    const result = await extractDeepUserMemories(parsed.data);
    sendJson(res, 200, result);
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal mengekstrak memori pengguna.');
    safeLog('memory_extract_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 200, { newMemories: [], reinforceIds: [] });
  }
});

// Import Skill from GitHub URL (SKILL.md / .md / .json / repo tree)
apiRouter.post('/skills/import-github', createSecurityMiddleware('tools'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const bodyParsed = githubImportSchema.safeParse(req.body || {});
    if (!bodyParsed.success) {
      sendJson(res, 400, { ok: false, error: 'URL GitHub wajib diisi.' });
      return;
    }
    const rawUrl = bodyParsed.data.url;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      sendJson(res, 400, { ok: false, error: 'URL GitHub tidak valid.' });
      return;
    }

    const allowedHosts = new Set([
      'github.com',
      'www.github.com',
      'raw.githubusercontent.com',
      'gist.github.com',
      'gist.githubusercontent.com',
    ]);
    if (parsedUrl.protocol !== 'https:' || !allowedHosts.has(parsedUrl.hostname.toLowerCase())) {
      sendJson(res, 400, {
        ok: false,
        error: 'Gunakan tautan HTTPS dari github.com, raw.githubusercontent.com, atau gist.github.com.',
      });
      return;
    }

    const fetchWithTimeout = async (target: string, accept = 'text/plain, application/json') => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const response = await fetch(target, {
          redirect: 'error',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Maria-AI-Skill-Importer/1.0',
            Accept: accept,
          },
        });
        return response;
      } finally {
        clearTimeout(timer);
      }
    };

    const fetchRawSkill = async (targetRawUrl: string, fileHint: string) => {
      const resp = await fetchWithTimeout(targetRawUrl);
      if (!resp.ok) return null;
      const text = await resp.text();
      if (!text || text.length > 512 * 1024) return null;
      return {
        ...parseSkillDocument(text, fileHint),
        sourceUrl: targetRawUrl,
      };
    };

    const host = parsedUrl.hostname.toLowerCase();
    const rawSegments = parsedUrl.pathname.split('/').filter(Boolean);
    const segments: string[] = [];
    for (const seg of rawSegments) {
      let decoded = seg;
      try {
        decoded = decodeURIComponent(seg);
      } catch {
        sendJson(res, 400, { ok: false, error: 'URL GitHub mengandung karakter path tidak valid.' });
        return;
      }
      if (!decoded || decoded === '.' || decoded === '..' || /[\\/\0]/.test(decoded)) {
        sendJson(res, 400, { ok: false, error: 'Path traversal pada URL GitHub tidak diizinkan.' });
        return;
      }
      segments.push(seg);
    }

    // Case 1: Direct raw URL
    if (host === 'raw.githubusercontent.com' || host === 'gist.githubusercontent.com') {
      const fileHint = segments[segments.length - 1] || 'SKILL.md';
      const skill = await fetchRawSkill(parsedUrl.toString(), fileHint);
      if (!skill) {
        sendJson(res, 404, { ok: false, error: 'File skill tidak ditemukan atau terlalu besar.' });
        return;
      }
      sendJson(res, 200, { ok: true, skill });
      return;
    }

    // Case 2: GitHub Gist URL
    if (host === 'gist.github.com') {
      const gistId = segments[segments.length - 1];
      if (!gistId || !/^[a-zA-Z0-9_-]{4,64}$/.test(gistId)) {
        sendJson(res, 400, { ok: false, error: 'ID Gist tidak valid.' });
        return;
      }
      const gistRes = await fetchWithTimeout(
        `https://api.github.com/gists/${encodeURIComponent(gistId)}`,
        'application/vnd.github+json'
      );
      if (!gistRes.ok) {
        sendJson(res, 404, { ok: false, error: 'Gist GitHub tidak ditemukan.' });
        return;
      }
      const gistData: any = await gistRes.json();
      const files = Object.values(gistData?.files || {}) as Array<{
        filename?: string;
        content?: string;
        raw_url?: string;
      }>;
      const candidate =
        files.find((f) => /skill\.md$/i.test(f.filename || '')) ||
        files.find((f) => /\.(md|txt|json)$/i.test(f.filename || '')) ||
        files[0];
      if (!candidate?.content) {
        sendJson(res, 404, { ok: false, error: 'Tidak ada berkas teks/markdown di dalam Gist.' });
        return;
      }
      const skill = {
        ...parseSkillDocument(candidate.content, candidate.filename || 'SKILL.md'),
        sourceUrl: candidate.raw_url || parsedUrl.toString(),
      };
      sendJson(res, 200, { ok: true, skill });
      return;
    }

    // Case 3: Standard github.com URL
    if (segments.length < 2) {
      sendJson(res, 400, { ok: false, error: 'Masukkan URL repositori atau file GitHub yang lengkap.' });
      return;
    }

    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, '');
    if (!/^[a-zA-Z0-9-]{1,39}$/.test(owner) || !/^[a-zA-Z0-9._-]{1,100}$/.test(repo)) {
      sendJson(res, 400, { ok: false, error: 'Nama pemilik atau repositori GitHub tidak valid.' });
      return;
    }

    // github.com/owner/repo/blob/branch/path...
    if (segments[2] === 'blob' && segments.length >= 5) {
      const branch = segments[3];
      const filePath = segments.slice(4).join('/');
      const rawTarget = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
      const skill = await fetchRawSkill(rawTarget, segments[segments.length - 1]);
      if (!skill) {
        sendJson(res, 404, { ok: false, error: 'Gagal mengunduh file skill dari GitHub.' });
        return;
      }
      sendJson(res, 200, { ok: true, skill });
      return;
    }

    // github.com/owner/repo/tree/branch/folder...
    if (segments[2] === 'tree' && segments.length >= 4) {
      const branch = segments[3];
      const folderPath = segments.slice(4).join('/');
      const directSkillUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${
        folderPath ? `${folderPath}/` : ''
      }SKILL.md`;
      const directSkill = await fetchRawSkill(
        directSkillUrl,
        segments[segments.length - 1] || 'SKILL.md'
      );
      if (directSkill) {
        sendJson(res, 200, { ok: true, skill: directSkill });
        return;
      }

      // Check folder contents via GitHub API
      const contentsRes = await fetchWithTimeout(
        `https://api.github.com/repos/${owner}/${repo}/contents/${folderPath}?ref=${encodeURIComponent(
          branch
        )}`,
        'application/vnd.github+json'
      );
      if (contentsRes.ok) {
        const items = await contentsRes.json();
        if (Array.isArray(items)) {
          const mdFiles = items.filter(
            (i: any) => i?.type === 'file' && /\.(md|json)$/i.test(i.name || '') && i.download_url
          );
          if (mdFiles.length === 1) {
            const single = await fetchRawSkill(mdFiles[0].download_url, mdFiles[0].name);
            if (single) {
              sendJson(res, 200, { ok: true, skill: single });
              return;
            }
          }
          if (mdFiles.length > 0) {
            sendJson(res, 200, {
              ok: true,
              candidates: mdFiles.slice(0, 20).map((f: any) => ({
                name: f.name,
                path: f.path,
                rawUrl: f.download_url,
              })),
            });
            return;
          }
        }
      }
    }

    // Repo root URL: github.com/owner/repo -> try SKILL.md on main/master or scan tree for SKILL.md
    const repoMetaRes = await fetchWithTimeout(
      `https://api.github.com/repos/${owner}/${repo}`,
      'application/vnd.github+json'
    );
    let defaultBranch = 'main';
    if (repoMetaRes.ok) {
      const repoMeta: any = await repoMetaRes.json();
      if (repoMeta?.default_branch) defaultBranch = String(repoMeta.default_branch);
    }

    const rootSkill = await fetchRawSkill(
      `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/SKILL.md`,
      repo
    );
    if (rootSkill) {
      sendJson(res, 200, { ok: true, skill: rootSkill });
      return;
    }

    // Scan repository tree for SKILL.md files
    const treeRes = await fetchWithTimeout(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(
        defaultBranch
      )}?recursive=1`,
      'application/vnd.github+json'
    );
    if (treeRes.ok) {
      const treeData: any = await treeRes.json();
      const entries = Array.isArray(treeData?.tree) ? treeData.tree : [];
      const skillEntries = entries.filter(
        (e: any) => e?.type === 'blob' && /(^|\/)SKILL\.md$/i.test(e.path || '')
      );
      if (skillEntries.length === 1) {
        const entry = skillEntries[0];
        const rawTarget = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${entry.path}`;
        const folderHint = entry.path.split('/').slice(-2, -1)[0] || repo;
        const single = await fetchRawSkill(rawTarget, folderHint);
        if (single) {
          sendJson(res, 200, { ok: true, skill: single });
          return;
        }
      }
      if (skillEntries.length > 1) {
        sendJson(res, 200, {
          ok: true,
          candidates: skillEntries.slice(0, 30).map((e: any) => ({
            name: e.path.split('/').slice(-2, -1)[0] || e.path,
            path: e.path,
            rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${e.path}`,
          })),
        });
        return;
      }
    }

    sendJson(res, 404, {
      ok: false,
      error: 'SKILL.md tidak ditemukan di URL GitHub tersebut. Coba tempel link langsung ke file SKILL.md atau .md-nya.',
    });
  } catch (err: any) {
    const cleanErr = redactError(err, 'Gagal mengimpor skill dari GitHub.');
    safeLog('github_import_error', req.caller?.actorKey || 'anon', { err: cleanErr }, 'error');
    sendJson(res, 500, {
      ok: false,
      error: cleanErr,
    });
  }
});

// Mount router on app for both /api and root paths
apiApp.use('/api', apiRouter);
apiApp.use(apiRouter);
