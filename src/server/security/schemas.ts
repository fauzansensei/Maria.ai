import { z } from 'zod';

const chatAttachmentSchema = z.object({
  type: z.enum(['image', 'video', 'audio', 'file']).default('file'),
  mimeType: z.string().max(120).optional().default('application/octet-stream'),
  data: z.string().max(24_000_000).optional(), // base64 payload limit
  fileUri: z.string().max(2048).optional(),
  name: z.string().max(255).optional(),
  size: z.number().nonnegative().max(200_000_000).optional(),
  isGif: z.boolean().optional(),
  analysisData: z.string().max(12_000_000).optional(),
  analysisMimeType: z.string().max(120).optional(),
  gifMeta: z
    .object({
      frameCount: z.number().int().nonnegative().max(100_000).optional(),
      durationMs: z.number().nonnegative().max(3_600_000).optional(),
      hasAudio: z.boolean().optional(),
    })
    .optional(),
});

const chatTurnSchema = z.object({
  role: z.enum(['user', 'model']),
  content: z.string().max(120_000).default(''),
  attachments: z.array(chatAttachmentSchema).max(12).optional(),
});

const deviceTimeSchema = z
  .object({
    iso: z.string().max(80).optional(),
    timestampMs: z.number().optional(),
    timeZone: z.string().max(100).optional(),
    utcOffsetMinutes: z.number().optional(),
    localFormatted: z.string().max(160).optional(),
  })
  .passthrough()
  .optional();

const activeConnectorSchema = z
  .object({
    id: z.string().max(128),
    source: z.enum(['core', 'connector', 'custom']).default('connector'),
    name: z.string().max(120),
    mentionTag: z.string().max(80).default(''),
    mcpUrl: z.string().max(1024).optional(),
    authType: z.enum(['none', 'bearer', 'header']).optional(),
    authHeaderName: z.string().max(80).optional(),
    authToken: z.string().max(2048).optional(),
    tools: z.array(z.string().max(120)).max(60).optional(),
    discoveredTools: z
      .array(
        z.object({
          name: z.string().max(120),
          description: z.string().max(4000).optional(),
          inputSchema: z.unknown().optional(),
        })
      )
      .max(60)
      .optional(),
  })
  .passthrough();

export const chatRequestSchema = z.object({
  messages: z.array(chatTurnSchema).min(1, 'Daftar pesan tidak boleh kosong.').max(100),
  mode: z.enum(['general', 'thinking', 'fast', 'search', 'maps', 'science']).optional(),
  systemInstruction: z.string().max(80_000).optional(),
  location: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
  withVoice: z.boolean().optional(),
  voiceName: z.string().max(60).optional(),
  personaId: z.string().max(60).optional(),
  webSearch: z.boolean().optional(),
  allowEmojis: z.boolean().optional(),
  deviceTime: deviceTimeSchema,
  userMemories: z.string().max(40_000).optional(),
  userName: z.string().max(120).optional(),
  activeConnectors: z.array(activeConnectorSchema).max(40).optional(),
  autonomousMode: z.boolean().optional(),
  networkMode: z.enum(['fast', 'normal', 'slow', 'very-slow']).optional(),
});

export const imageRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt atau instruksi gambar wajib diisi.').max(4000),
  imageSize: z.enum(['1K', '2K', '4K']).optional(),
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  baseImage: z.string().max(20_000_000).optional(),
  mimeType: z.string().max(80).optional(),
  engine: z
    .enum([
      'nano-banana-2',
      'flash-image',
      'nano-banana-2.1',
      'nano-banana',
      'flash-lite',
      'free',
      'auto',
    ])
    .optional(),
});

export const ttsRequestSchema = z.object({
  text: z.string().trim().min(1, 'Teks untuk suara wajib diisi.').max(12_000),
  voiceName: z.string().max(60).optional(),
  personaId: z.string().max(60).optional(),
  model: z.string().max(80).optional(),
});

export const liveTurnRequestSchema = z
  .object({
    audioBase64: z.string().max(24_000_000).optional(),
    audioMimeType: z.string().max(80).optional(),
    imageBase64: z.string().max(20_000_000).optional(),
    imageMimeType: z.string().max(80).optional(),
    textPrompt: z.string().max(20_000).optional(),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'model']),
          content: z.string().max(24_000),
        })
      )
      .max(30)
      .optional(),
    voiceName: z.string().max(60).optional(),
    personaId: z.string().max(60).optional(),
    customInstruction: z.string().max(80_000).optional(),
    userMemories: z.string().max(40_000).optional(),
    userName: z.string().max(120).optional(),
    deviceTime: deviceTimeSchema,
    allowEmojis: z.boolean().optional(),
    voiceLanguage: z.enum(['auto', 'id-ID', 'en-US']).optional(),
    appLanguage: z.enum(['Indonesia', 'English']).optional(),
    liveTranslation: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.audioBase64 || v.imageBase64 || (v.textPrompt && v.textPrompt.trim())), {
    message: 'Input suara, visual, atau teks wajib disertakan.',
  });

export const liveVisualImageSchema = z.object({
  title: z.string().max(300).optional(),
  formula: z.string().max(400).optional(),
  summary: z.string().max(1000).optional(),
});

export const connectorTestSchema = z.object({
  url: z.string().trim().min(1, 'URL endpoint konektor wajib diisi.').max(1024),
  authType: z.enum(['none', 'bearer', 'header']).optional(),
  authHeaderName: z.string().max(100).optional(),
  authToken: z.string().max(2048).optional(),
});

export const visualSearchRequestSchema = z.object({
  query: z.string().trim().min(1, 'Query visual wajib diisi.').max(300),
  type: z.enum(['diagram', 'photo']).optional(),
  caption: z.string().max(400).optional(),
  sourceHint: z.string().max(160).optional(),
  sourceUrls: z.array(z.string().max(1024)).max(6).optional(),
});

export const memorySummarySchema = z.object({
  memories: z
    .array(
      z.object({
        text: z.string().max(1000),
        category: z.string().max(60).optional(),
      })
    )
    .max(100)
    .optional()
    .default([]),
  userName: z.string().max(120).optional().default(''),
  conversationTitles: z.array(z.string().max(240)).max(50).optional().default([]),
  recentExcerpts: z.array(z.string().max(600)).max(30).optional().default([]),
  language: z.enum(['Indonesia', 'English']).optional().default('Indonesia'),
});

export const githubImportSchema = z.object({
  url: z.string().trim().min(1, 'URL GitHub wajib diisi.').max(1024),
});

export const uploadFinalizeSchema = z.object({
  uploadId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{4,80}$/, 'Parameter uploadId tidak valid.'),
  totalChunks: z.coerce.number().int().min(1).max(500),
  fileName: z.string().max(200).optional().default('video.mp4'),
  mimeType: z.string().max(120).optional().default('video/mp4'),
});
