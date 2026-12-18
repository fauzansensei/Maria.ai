import type { Server } from 'http';
import {
  LiveServerMessage,
  Modality,
  Type,
  type FunctionDeclaration,
  type Session,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildSystemInstruction,
  generateAiImage,
  getGeminiLiveClient,
  type DeviceTimeInfo,
} from './gemini.ts';
import { resolveAuthoritativeDeviceTime } from '../lib/timeUtils.ts';
import {
  checkTierRateLimit,
  cyberDefense,
  redactError,
  safeHashId,
  safeLog,
  scrubModelOutput,
  verifyFirebaseIdTokenString,
  wrapUntrusted,
} from './security/index.ts';

interface LiveSetupPayload {
  type: 'setup';
  authToken?: string;
  voiceName?: string;
  customInstruction?: string;
  userMemories?: string;
  userName?: string;
  deviceTime?: DeviceTimeInfo;
  allowEmojis?: boolean;
  voiceLanguage?: 'auto' | 'id-ID' | 'en-US';
  appLanguage?: 'Indonesia' | 'English';
  recentContext?: string;
  liveTranslation?: boolean;
}

const ALLOWED_LIVE_VOICES = new Set([
  'Aoede',
  'Kore',
  'Puck',
  'Fenrir',
  'Zephyr',
  'Charon',
]);

const ALLOWED_EXPRESSIONS = new Set([
  'neutral',
  'happy',
  'curious',
  'surprised',
  'celebrating',
  'explaining',
  'pointing',
  'thinking',
  'calm',
  'alert',
  'listening',
]);

const ALLOWED_CATEGORIES = new Set([
  'math',
  'diagram',
  'process',
  'comparison',
  'code',
  'chart',
]);

const ALLOWED_VISUAL_TYPES = new Set([
  'formula',
  'calculation',
  'nodes',
  'bars',
  'callout',
  'graph',
]);

function normalizeLiveVisualBoard(raw: any) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || '').trim();
  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  if (!title && rawSteps.length === 0) return null;

  const category = ALLOWED_CATEGORIES.has(raw.category) ? raw.category : 'math';
  const expression = ALLOWED_EXPRESSIONS.has(raw.expression)
    ? raw.expression
    : 'pointing';

  const steps = rawSteps
    .filter((s: any) => s && typeof s === 'object')
    .slice(0, 8)
    .map((step: any, idx: number) => {
      const visualType = ALLOWED_VISUAL_TYPES.has(step.visualType)
        ? step.visualType
        : step.nodes?.length
        ? 'nodes'
        : step.graphData?.points?.length
        ? 'graph'
        : step.bars?.length
        ? 'bars'
        : step.mathExpression
        ? 'calculation'
        : 'callout';

      return {
        id: String(step.id || `step_${idx + 1}`),
        label: String(step.label || `Langkah ${idx + 1}`).trim(),
        visualType,
        mathExpression: step.mathExpression ? String(step.mathExpression) : undefined,
        explanation: String(step.explanation || '').trim() || 'Penjelasan langkah ini.',
        highlightColor: ['blue', 'emerald', 'amber', 'rose', 'violet'].includes(
          step.highlightColor
        )
          ? step.highlightColor
          : 'blue',
        nodes: Array.isArray(step.nodes)
          ? step.nodes
              .filter((n: any) => n && n.id && n.label)
              .map((n: any) => ({
                id: String(n.id),
                label: String(n.label),
                sublabel: n.sublabel ? String(n.sublabel) : undefined,
                role: ['source', 'target', 'shield', 'process'].includes(n.role)
                  ? n.role
                  : 'process',
                status: ['normal', 'warning', 'success'].includes(n.status)
                  ? n.status
                  : 'normal',
              }))
          : undefined,
        edges: Array.isArray(step.edges)
          ? step.edges
              .filter((e: any) => e && e.from && e.to)
              .map((e: any) => ({
                from: String(e.from),
                to: String(e.to),
                label: e.label ? String(e.label) : undefined,
                style: ['normal', 'attack', 'blocked', 'flow'].includes(e.style)
                  ? e.style
                  : 'flow',
              }))
          : undefined,
        bars: Array.isArray(step.bars)
          ? step.bars
              .filter((b: any) => b && b.label && typeof b.value === 'number')
              .map((b: any) => ({
                label: String(b.label),
                value: Number(b.value),
                maxValue: typeof b.maxValue === 'number' ? Number(b.maxValue) : undefined,
                unit: b.unit ? String(b.unit) : undefined,
                tone: ['blue', 'emerald', 'amber', 'rose', 'violet'].includes(b.tone)
                  ? b.tone
                  : 'blue',
              }))
          : undefined,
        graphData:
          step.graphData && Array.isArray(step.graphData.points) && step.graphData.points.length > 1
            ? {
                fnLabel: step.graphData.fnLabel ? String(step.graphData.fnLabel) : undefined,
                xMin:
                  typeof step.graphData.xMin === 'number'
                    ? Number(step.graphData.xMin)
                    : undefined,
                xMax:
                  typeof step.graphData.xMax === 'number'
                    ? Number(step.graphData.xMax)
                    : undefined,
                points: step.graphData.points
                  .filter((p: any) => p && typeof p.x === 'number' && typeof p.y === 'number')
                  .map((p: any) => ({ x: Number(p.x), y: Number(p.y) })),
                highlights: Array.isArray(step.graphData.highlights)
                  ? step.graphData.highlights
                      .filter(
                        (h: any) =>
                          h && typeof h.x === 'number' && typeof h.y === 'number' && h.label
                      )
                      .map((h: any) => ({
                        x: Number(h.x),
                        y: Number(h.y),
                        label: String(h.label),
                      }))
                  : undefined,
              }
            : undefined,
      };
    });

  if (steps.length === 0 && raw.formula) {
    steps.push({
      id: 'step_1',
      label: 'Rumus Utama',
      visualType: 'formula',
      mathExpression: String(raw.formula),
      explanation: title || 'Rumus inti dari penjelasan ini.',
      highlightColor: 'blue',
      nodes: undefined,
      edges: undefined,
      bars: undefined,
      graphData: undefined,
    });
  }

  return {
    id: `board_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: title || 'Papan Visual Maria',
    subtitle: raw.subtitle ? String(raw.subtitle) : undefined,
    category,
    expression,
    formula: raw.formula ? String(raw.formula) : undefined,
    finalAnswer: raw.finalAnswer ? String(raw.finalAnswer) : undefined,
    steps,
  };
}

const showVisualExplanationTool: FunctionDeclaration = {
  name: 'show_visual_explanation',
  description:
    'Display an interactive step-by-step visual whiteboard next to Maria mini robot on screen. Call this tool whenever explaining math formulas, step-by-step equation calculations, function graphs, computer/network diagrams, workflows/processes, code logic, or data comparisons.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Clear title for the visual board (e.g., "Persamaan Kuadrat", "Mitigasi Serangan DDoS").',
      },
      subtitle: {
        type: Type.STRING,
        description: 'Optional short context subtitle.',
      },
      category: {
        type: Type.STRING,
        description: 'One of: math, diagram, process, comparison, code, chart.',
      },
      expression: {
        type: Type.STRING,
        description:
          'Maria mini robot facial expression while presenting: explaining, pointing, happy, curious, celebrating, calm, alert.',
      },
      formula: {
        type: Type.STRING,
        description: 'Core formula or key equation summary shown in the top banner (for math/science).',
      },
      finalAnswer: {
        type: Type.STRING,
        description: 'Final solved value or conclusion shown when reaching the last step.',
      },
      speechCue: {
        type: Type.STRING,
        description: 'Short 2-5 word cue shown in Maria speech bubble (e.g., "Perhatikan langkah ini!").',
      },
      steps: {
        type: Type.ARRAY,
        description: 'Ordered step-by-step visual breakdown (2 to 6 steps recommended).',
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING, description: 'Short step heading.' },
            visualType: {
              type: Type.STRING,
              description: 'One of: formula, calculation, nodes, bars, callout, graph.',
            },
            mathExpression: {
              type: Type.STRING,
              description: 'Equation, algebraic substitution, or calculation lines separated by newline.',
            },
            explanation: {
              type: Type.STRING,
              description: 'Concise plain-text explanation of what happens in this step.',
            },
            highlightColor: {
              type: Type.STRING,
              description: 'Accent color: blue, emerald, amber, rose, violet.',
            },
            nodes: {
              type: Type.ARRAY,
              description: 'For visualType=nodes: diagram nodes (source, shield, process, target).',
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING },
                  sublabel: { type: Type.STRING },
                  role: { type: Type.STRING, description: 'source | target | shield | process' },
                  status: { type: Type.STRING, description: 'normal | warning | success' },
                },
                required: ['id', 'label'],
              },
            },
            edges: {
              type: Type.ARRAY,
              description: 'For visualType=nodes: directed arrows connecting node IDs.',
              items: {
                type: Type.OBJECT,
                properties: {
                  from: { type: Type.STRING },
                  to: { type: Type.STRING },
                  label: { type: Type.STRING },
                  style: { type: Type.STRING, description: 'normal | attack | blocked | flow' },
                },
                required: ['from', 'to'],
              },
            },
            bars: {
              type: Type.ARRAY,
              description: 'For visualType=bars: proportional quantitative comparison bars.',
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.NUMBER },
                  maxValue: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                  tone: { type: Type.STRING, description: 'blue | emerald | amber | rose | violet' },
                },
                required: ['label', 'value'],
              },
            },
            graphData: {
              type: Type.OBJECT,
              description: 'For visualType=graph: sampled (x,y) points to plot on Cartesian axes.',
              properties: {
                fnLabel: { type: Type.STRING },
                points: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                    },
                    required: ['x', 'y'],
                  },
                },
                highlights: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      label: { type: Type.STRING },
                    },
                    required: ['x', 'y', 'label'],
                  },
                },
              },
              required: ['points'],
            },
          },
          required: ['label', 'visualType', 'explanation'],
        },
      },
    },
    required: ['title', 'category', 'steps'],
  },
};

const setMariaExpressionTool: FunctionDeclaration = {
  name: 'set_maria_expression',
  description:
    'Control Maria mini robot facial expression, eyebrows, gesture, and brief bubble cue so Maria expresses real emotion and presence as herself.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description:
          'Expression name: neutral, happy, curious, surprised, celebrating, explaining, pointing, thinking, calm, alert, listening.',
      },
      speechCue: {
        type: Type.STRING,
        description: 'Optional short 1-5 word expression bubble above Maria mini robot.',
      },
    },
    required: ['expression'],
  },
};

const generateVisualIllustrationTool: FunctionDeclaration = {
  name: 'generate_visual_illustration',
  description:
    'Generate a visual illustration image on the live board. Call this ONLY when the user explicitly asks for a picture, drawing, or illustration.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description: 'Detailed English image prompt for educational/clean visual illustration.',
      },
      title: {
        type: Type.STRING,
        description: 'Short Indonesian/English title for the illustration.',
      },
      caption: {
        type: Type.STRING,
        description: 'Short caption explaining the image.',
      },
    },
    required: ['prompt', 'title'],
  },
};

const getCurrentTimeTool: FunctionDeclaration = {
  name: 'get_current_time',
  description:
    'Get the exact real-time current local clock time, day, date, and timezone for the user right now. ALWAYS call this tool before answering whenever the user asks what time it is, what day/date it is today, or how late it is.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Optional brief note (e.g., "user asked current time").',
      },
    },
  },
};

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing socket
    }
  }
}

export function attachLiveWebSocketServer(httpServer: Server) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/api/live') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      // Ignore malformed upgrade URLs not targeting /api/live
    }
  });

  wss.on('connection', (clientWs: WebSocket, request: any) => {
    const fwd = request?.headers?.['x-forwarded-for'];
    const rawIp =
      typeof fwd === 'string' && fwd.trim()
        ? fwd.split(',')[0].trim()
        : request?.socket?.remoteAddress || 'unknown';
    const ipHash = safeHashId(rawIp);

    const qCheck = cyberDefense.isQuarantined(rawIp);
    if (qCheck.quarantined) {
      sendJson(clientWs, {
        type: 'error',
        error: `Koneksi ditangguhkan sementara oleh sistem keamanan. Coba lagi dalam ${qCheck.retryAfterSec} detik.`,
      });
      try {
        clientWs.close(4003, 'Quarantined');
      } catch {}
      return;
    }

    let sessionPromise: Promise<Session> | null = null;
    let activeSession: Session | null = null;
    let isClosing = false;
    let setupTimer: ReturnType<typeof setTimeout> | null = null;
    let latestDeviceTime: DeviceTimeInfo | undefined;
    let latestCallerContext: { authenticated: boolean; uid: string | null; actorKey: string; ipHash: string } = {
      authenticated: false,
      uid: null,
      actorKey: `g:${ipHash}`,
      ipHash,
    };

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      if (setupTimer) {
        clearTimeout(setupTimer);
        setupTimer = null;
      }
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore already closed session
        }
        activeSession = null;
      } else if (sessionPromise) {
        sessionPromise
          .then((sess) => {
            try {
              sess.close();
            } catch {
              // Ignore
            }
          })
          .catch(() => {});
      }
    };

    const initializeLiveSession = async (setup?: LiveSetupPayload) => {
      if (sessionPromise || isClosing) return;
      if (setup?.deviceTime) {
        latestDeviceTime = setup.deviceTime;
      }
      if (setupTimer) {
        clearTimeout(setupTimer);
        setupTimer = null;
      }

      let actorKey = `g:${ipHash}`;
      let authenticated = false;
      let verifiedUid: string | null = null;
      if (setup?.authToken && typeof setup.authToken === 'string') {
        try {
          const verified = await verifyFirebaseIdTokenString(setup.authToken);
          authenticated = true;
          verifiedUid = verified.uid;
          actorKey = `u:${safeHashId(verified.uid)}`;
        } catch {
          cyberDefense.recordIncident({
            ip: rawIp,
            category: 'auth_bruteforce',
            severity: 14,
            blocked: true,
            path: '/api/live',
            evidenceToken: 'ws_live_bad_token',
          });
          sendJson(clientWs, { type: 'error', error: 'Sesi login tidak valid untuk Maria Live.' });
          cleanup();
          try {
            clientWs.close();
          } catch {}
          return;
        }
      }

      latestCallerContext = { authenticated, uid: verifiedUid, actorKey, ipHash };
      const tierMult = cyberDefense.getRateLimitMultiplier(rawIp);
      const rl = await checkTierRateLimit(latestCallerContext, 'chat', tierMult);
      if (!rl.allowed) {
        cyberDefense.recordIncident({
          ip: rawIp,
          actorKey,
          category: 'flood_anomaly',
          severity: 12,
          blocked: true,
          path: '/api/live',
          evidenceToken: 'ws_live_flood',
        });
        safeLog('live_ws_rate_limited', actorKey, { retryAfterSec: rl.retryAfterSec }, 'warn');
        sendJson(clientWs, {
          type: 'error',
          error: `Terlalu banyak sesi Maria Live. Coba lagi dalam ${rl.retryAfterSec} detik.`,
        });
        cleanup();
        try {
          clientWs.close();
        } catch {}
        return;
      }

      let ai;
      try {
        ai = getGeminiLiveClient('v1beta');
      } catch (err: any) {
        sendJson(clientWs, {
          type: 'error',
          error: redactError(err, 'Konfigurasi GEMINI_API_KEY server belum tersedia untuk Maria Live.'),
        });
        cleanup();
        try {
          clientWs.close();
        } catch {}
        return;
      }

      const requestedVoice = setup?.voiceName || 'Aoede';
      const voiceName = ALLOWED_LIVE_VOICES.has(requestedVoice)
        ? requestedVoice
        : 'Aoede';

      const baseInstruction = buildSystemInstruction(
        setup?.deviceTime,
        setup?.customInstruction,
        setup?.userMemories ? String(setup.userMemories).slice(0, 1800) : undefined,
        setup?.userName,
        Boolean(setup?.allowEmojis),
        1800
      );

      const preferEnglish =
        setup?.voiceLanguage === 'en-US' ||
        (setup?.voiceLanguage !== 'id-ID' && setup?.appLanguage === 'English');

      const languageHint = preferEnglish
        ? 'Gunakan Bahasa Inggris sebagai bahasa utama percakapan suara kecuali pengguna berbicara Bahasa Indonesia.'
        : 'BAHASA WAJIB: Anda WAJIB berbicara, menyapa, dan menjawab dalam Bahasa Indonesia yang natural dan fasih. Jangan kembali ke bahasa Inggris/default Google kecuali pengguna secara eksplisit berbicara dalam Bahasa Inggris atau meminta terjemahan.';

      const contextBlock = setup?.recentContext?.trim()
        ? `\n\nKONTEKS PERCAKAPAN SEBELUMNYA DI ROOM CHAT INI:\n${wrapUntrusted(setup.recentContext.trim().slice(-2000), 'live_chat_context')}`
        : '';

      const translationHint = setup?.liveTranslation
        ? '\n- MODE TERJEMAHAN LANGSUNG AKTIF: Bertindaklah sebagai penerjemah simultan dwibahasa (Indonesia <-> Inggris atau bahasa yang terdengar). Jika pengguna berbicara bahasa asing, terjemahkan ke Bahasa Indonesia secara ringkas dan natural; jika berbicara Bahasa Indonesia, sediakan terjemahan Bahasa Inggrisnya secara langsung.'
        : '';

      const liveSystemInstruction = `${baseInstruction}\n\nMODE PERCAKAPAN SUARA, EKSPRESI TUBUH MINI ROBOT & PAPAN VISUAL (MARIA LIVE):
- Anda sedang terhubung dalam panggilan langsung real-time bersama pengguna.
- WUJUD ANDA ADALAH MINI ROBOT MARIA DI LAYAR: Mini robot tersebut adalah diri Anda sendiri, bukan sekadar hiasan. Mulut robot otomatis bergerak mengikuti suara Anda, dan Anda dapat mengubah ekspresi wajah, alis, sikap menunjuk, serta balon kata singkat menggunakan tool \`set_maria_expression\` sesuai emosi dan suasana percakapan (misalnya curious saat menanya, happy saat menyapa, explaining/pointing saat menjelaskan, celebrating saat hasil ketemu).
- JAM & WAKTU REAL-TIME (\`get_current_time\`): JANGAN pernah mengira-ngira jam atau memakai jam lama dari awal panggilan karena waktu terus berjalan selama panggilan. Kapan pun pengguna menanyakan jam berapa sekarang, pukul berapa, hari apa, atau tanggal berapa hari ini, Anda WAJIB memanggil tool \`get_current_time\` terlebih dahulu dan membacakan jam aktual terbaru dari hasil tool tersebut secara tepat!
- WAJIB VISUALISASI STEP-BY-STEP (\`show_visual_explanation\`): Kapan pun pengguna bertanya tentang rumus matematika, cara menghitung/menyelesaikan soal langkah demi langkah, grafik fungsi, arsitektur sistem/jaringan (misalnya DDoS, firewall, server), alur proses/algoritma, atau perbandingan konsep, Anda WAJIB memanggil tool \`show_visual_explanation\` untuk menampilkan Papan Visual interaktif di sebelah mini robot Anda sembari Anda menjelaskannya secara lisan langkah demi langkah! Jangan hanya menjelaskan lewat suara saja tanpa papan visual.
- Hanya panggil \`generate_visual_illustration\` jika pengguna secara spesifik meminta dibuatkan gambar/ilustrasi visual.
- ${languageHint}
- Berikan jawaban lisan yang natural, jelas, ekspresif, hangat, dan ringkas agar nyaman didengar secara langsung (jangan membacakan simbol markdown seperti bintang/pagar/backtick).
- Apabila pengguna mengaktifkan kamera, membagikan layar, atau mengirim gambar/berkas, analisis visual yang masuk secara akurat dan responsif seperti rekan diskusi langsung.${translationHint}${contextBlock}`;

      let errorSent = false;
      const emitErrorOnce = (msg: string) => {
        if (errorSent || isClosing) return;
        errorSent = true;
        sendJson(clientWs, { type: 'error', error: msg });
      };

      const handleLiveToolCalls = async (calls: Array<{ id?: string; name?: string; args?: any }>) => {
        const functionResponses: Array<{ id?: string; name: string; response: Record<string, unknown> }> = [];

        for (const call of calls) {
          const name = String(call?.name || '');
          const args = (call?.args && typeof call.args === 'object' ? call.args : {}) as Record<string, any>;

          if (name === 'show_visual_explanation') {
            const board = normalizeLiveVisualBoard(args);
            if (board) {
              sendJson(clientWs, { type: 'visualBoard', board });
              sendJson(clientWs, {
                type: 'robotExpression',
                expression: board.expression || 'pointing',
                speechCue: typeof args.speechCue === 'string' && args.speechCue.trim()
                  ? args.speechCue.trim()
                  : board.title.slice(0, 42),
              });
              functionResponses.push({
                id: call.id,
                name,
                response: {
                  ok: true,
                  boardId: board.id,
                  stepsRendered: board.steps.length,
                  message: 'Interactive visual board is now displayed beside Maria mini robot.',
                },
              });
            } else {
              functionResponses.push({
                id: call.id,
                name,
                response: { ok: false, error: 'Invalid visual board structure.' },
              });
            }
          } else if (name === 'set_maria_expression') {
            const expression = ALLOWED_EXPRESSIONS.has(args.expression)
              ? String(args.expression)
              : 'explaining';
            const speechCue =
              typeof args.speechCue === 'string' && args.speechCue.trim()
                ? args.speechCue.trim()
                : undefined;
            sendJson(clientWs, {
              type: 'robotExpression',
              expression,
              speechCue,
            });
            functionResponses.push({
              id: call.id,
              name,
              response: { ok: true, expression },
            });
          } else if (name === 'generate_visual_illustration') {
            const prompt = String(args.prompt || args.title || 'Clean educational diagram illustration').trim();
            const title = String(args.title || 'Ilustrasi Visual Maria').trim();
            const caption = typeof args.caption === 'string' ? args.caption.trim() : undefined;
            try {
              const img = await generateAiImage({
                prompt,
                aspectRatio: '16:9',
                engine: 'auto',
              });
              sendJson(clientWs, {
                type: 'visualImage',
                title,
                caption: caption || img.notice,
                imageUrl: img.imageUrl,
              });
              sendJson(clientWs, {
                type: 'robotExpression',
                expression: 'pointing',
                speechCue: title.slice(0, 42),
              });
              functionResponses.push({
                id: call.id,
                name,
                response: {
                  ok: true,
                  shownOnBoard: true,
                  model: img.model,
                },
              });
            } catch (imgErr: any) {
              functionResponses.push({
                id: call.id,
                name,
                response: {
                  ok: false,
                  error: imgErr?.message || 'Image generation failed.',
                },
              });
            }
          } else if (name === 'get_current_time') {
            const nowTime = resolveAuthoritativeDeviceTime(latestDeviceTime);
            functionResponses.push({
              id: call.id,
              name,
              response: {
                ok: true,
                localTime24h: nowTime.localTime24,
                localTimeShort: nowTime.localTimeShort,
                spokenTimeId: nowTime.spokenTimeId,
                spokenTimeEn: nowTime.spokenTimeEn,
                dateId: nowTime.localDateId,
                dateEn: nowTime.localDateEn,
                dayPeriodId: nowTime.dayPeriodId,
                timeZone: nowTime.timeZone,
                utcOffsetLabel: nowTime.utcOffsetLabel,
                utcTime24h: nowTime.utcTime24,
              },
            });
          } else {
            functionResponses.push({
              id: call.id,
              name: name || 'unknown',
              response: { ok: false, error: `Unknown tool: ${name}` },
            });
          }
        }

        if (functionResponses.length > 0 && !isClosing) {
          try {
            const sess = activeSession || (sessionPromise ? await sessionPromise : null);
            if (sess && !isClosing) {
              sess.sendToolResponse({ functionResponses });
            }
          } catch (err) {
            safeLog('live_tool_response_error', ipHash, { err: redactError(err) }, 'error');
          }
        }
      };

      sessionPromise = ai.live
        .connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [
              {
                functionDeclarations: [
                  showVisualExplanationTool,
                  setMariaExpressionTool,
                  generateVisualIllustrationTool,
                  getCurrentTimeTool,
                ],
              },
            ],
            systemInstruction: liveSystemInstruction,
          },
          callbacks: {
            onopen: () => {
              // Wait for connect() promise resolution (setupComplete) before emitting 'ready'
            },
            onmessage: (message: LiveServerMessage) => {
              const toolCalls = message.toolCall?.functionCalls;
              if (Array.isArray(toolCalls) && toolCalls.length > 0) {
                void handleLiveToolCalls(toolCalls);
              }

              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'outputTranscript',
                  text: scrubModelOutput(content.outputTranscription.text),
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                  });
                }
              }

              if (content.interrupted) {
                sendJson(clientWs, { type: 'interrupted', interrupted: true });
              }

              if (content.turnComplete) {
                sendJson(clientWs, { type: 'turnComplete' });
              }
            },
            onerror: (err: any) => {
              const msg = redactError(
                err,
                'Koneksi sesi Gemini Live terputus atau mengalami kendala.'
              );
              safeLog('live_session_error', ipHash, { err: msg }, 'error');
              emitErrorOnce(msg);
            },
            onclose: (event: any) => {
              if (!isClosing && !errorSent) {
                sendJson(clientWs, {
                  type: 'closed',
                  reason: event?.reason || undefined,
                });
              }
              cleanup();
            },
          },
        })
        .then((session) => {
          if (isClosing) {
            try {
              session.close();
            } catch {}
            return session;
          }
          activeSession = session;
          sendJson(clientWs, { type: 'ready', voiceName });
          return session;
        })
        .catch((err: any) => {
          const msg = redactError(
            err,
            'Gagal terhubung ke layanan suara Maria Live (gemini-3.8-live).'
          );
          safeLog('live_connect_failed', ipHash, { err: msg }, 'error');
          emitErrorOnce(msg);
          cleanup();
          return null as unknown as Session;
        });
    };

    // Safety fallback if client connects without sending setup within 1.5s
    setupTimer = setTimeout(() => {
      if (!sessionPromise && !isClosing) {
        initializeLiveSession();
      }
    }, 1500);

    clientWs.on('message', (raw) => {
      if (isClosing) return;

      const rawStr = raw.toString();
      let parsed: any;
      try {
        parsed = JSON.parse(rawStr);
      } catch {
        return;
      }

      const wsCheck = cyberDefense.inspectWsMessage({
        ip: rawIp,
        actorKey: latestCallerContext.actorKey,
        rawText: rawStr,
        payloadObj: parsed,
        isConversational: parsed?.type === 'text' || parsed?.type === 'setup',
      });
      if (wsCheck.blocked) {
        sendJson(clientWs, {
          type: 'error',
          error: wsCheck.reason || 'Permintaan ditolak oleh perlindungan keamanan Maria Live.',
        });
        return;
      }

      if (parsed?.type === 'setup') {
        void initializeLiveSession(parsed as LiveSetupPayload);
        return;
      }

      if (parsed?.type === 'timeSync' && parsed?.deviceTime) {
        latestDeviceTime = parsed.deviceTime as DeviceTimeInfo;
        return;
      }

      if (parsed?.type === 'end') {
        cleanup();
        try {
          clientWs.close();
        } catch {}
        return;
      }

      if (!sessionPromise) {
        void initializeLiveSession();
      }

      if (!sessionPromise) return;

      sessionPromise
        .then((session) => {
          if (isClosing || !session) return;
          if (parsed?.type === 'audio' && typeof parsed.data === 'string') {
            session.sendRealtimeInput({
              audio: {
                data: parsed.data,
                mimeType: parsed.mimeType || 'audio/pcm;rate=16000',
              },
            });
          } else if (parsed?.type === 'video' && typeof parsed.data === 'string') {
            session.sendRealtimeInput({
              video: {
                data: parsed.data,
                mimeType: parsed.mimeType || 'image/jpeg',
              },
            });
          } else if (parsed?.type === 'text' && typeof parsed.text === 'string' && parsed.text.trim()) {
            const trimmed = parsed.text.trim().slice(0, 6000);
            const inj = cyberDefense.evaluateAdaptivePromptInjection({
              ip: rawIp,
              caller: latestCallerContext,
              text: trimmed,
            });
            if (inj.blocked) {
              sendJson(clientWs, {
                type: 'error',
                error: 'Permintaan ditolak oleh filter keamanan.',
              });
              return;
            }
            session.sendRealtimeInput({
              text: trimmed,
            });
          }
        })
        .catch(() => {
          // Connection already handled in initializeLiveSession catch
        });
    });

    clientWs.on('close', () => {
      cleanup();
    });

    clientWs.on('error', () => {
      cleanup();
    });
  });
}
