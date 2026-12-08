import express, { Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  generateChatResponse,
  generateChatResponseStream,
  generateAiImage,
  generateSpeechAudio,
  uploadMediaFileToGemini,
  generateLiveTurnResponse,
  generateMemorySummarySections,
} from './gemini.ts';
import { testAndDiscoverConnector } from './connectorsEngine.ts';
import { fetchProxiedImage, searchInformationalVisual } from './visualSearch.ts';
import { parseSkillDocument } from '../lib/skillParser.ts';
import {
  type AuthenticatedRequest,
  createSecurityMiddleware,
  evaluatePromptInjectionGuard,
  getServerGeminiApiKey,
  hashId,
  redactError,
  safeLog,
} from './security/index.ts';
import {
  chatRequestSchema,
  connectorTestSchema,
  githubImportSchema,
  imageRequestSchema,
  liveTurnRequestSchema,
  liveVisualImageSchema,
  memorySummarySchema,
  ttsRequestSchema,
  uploadFinalizeSchema,
  visualSearchRequestSchema,
} from './security/schemas.ts';

export const apiApp = express();
export const apiRouter = express.Router();

apiApp.set('trust proxy', 1);
apiApp.disable('x-powered-by');
apiApp.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
apiApp.use(express.json({ limit: '35mb' }));
apiApp.use(express.urlencoded({ extended: true, limit: '35mb' }));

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
    safeLog('connector_test_error', req.caller?.actorKey || 'anon', { err: redactError(err) }, 'warn');
    sendJson(res, 400, {
      ok: false,
      mode: 'rest',
      latencyMs: 0,
      tools: [],
      message: redactError(err, 'Gagal menguji koneksi endpoint.'),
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

    let tokensSent = 0;
    try {
      const stream = generateChatResponseStream({
        messages: messages as any,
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
            messages: messages as any,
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

    const result = await generateChatResponse({
      messages: messages as any,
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

// Image Generation & Editing (Gemini Nano Banana 2.1 & Free Trial Engine)
apiRouter.post(['/generate-image', '/edit-image'], createSecurityMiddleware('media'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = imageRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      sendJson(res, 400, { error: parsed.error.issues[0]?.message || 'Prompt atau instruksi gambar wajib diisi.' });
      return;
    }

    safeLog('image_request', req.caller?.actorKey || 'anon', { engine: parsed.data.engine || 'auto' });
    const result = await generateAiImage(parsed.data);

    sendJson(res, 200, result);
  } catch (error: any) {
    const cleanErr = redactError(error, 'Gagal memproses gambar.');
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
