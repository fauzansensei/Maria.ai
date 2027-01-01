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
  planTier: z.enum(['free', 'plus', 'pro', 'ultra']).optional(),
  thinkingEffort: z.enum(['low', 'medium', 'high']).optional(),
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
      'cf-flux',
      'auto',
    ])
    .optional(),
});

export const cfImageRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, 'Prompt kosong')
    .max(2000, 'Prompt terlalu panjang (maksimal 2000 karakter).'),
  steps: z.coerce.number().int().min(1).max(8).optional(),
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
    planTier: z.enum(['free', 'plus', 'pro', 'ultra']).optional(),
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

export const browserFetchSchema = z.object({
  url: z.string().trim().min(3, 'Alamat URL wajib diisi.').max(2048),
});

export const browserSearchSchema = z.object({
  query: z.string().trim().min(1, 'Kata kunci pencarian wajib diisi.').max(300),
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

export const memoryExtractSchema = z.object({
  userMessage: z.string().trim().min(1).max(6000),
  assistantReply: z.string().max(4000).optional().default(''),
  recentHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'model']),
        content: z.string().max(1500),
      })
    )
    .max(8)
    .optional()
    .default([]),
  existingMemories: z
    .array(
      z.object({
        id: z.string().max(128),
        text: z.string().max(1000),
        category: z.enum(['personal', 'preferences', 'work', 'goals', 'other']).optional(),
        importance: z.coerce.number().min(1).max(5).optional(),
      })
    )
    .max(100)
    .optional()
    .default([]),
  userName: z.string().max(120).optional().default(''),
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

const safeFirestoreIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,128}$/, 'ID dokumen Firestore tidak valid.');

const safeDatabaseIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_()\-]{1,128}$/, 'ID database Firestore tidak valid.');

const syncAttachmentSchema = z.object({
  id: z.string().max(128).optional(),
  name: z.string().max(256).optional(),
  size: z.coerce.number().nonnegative().optional(),
  mimeType: z.string().max(120).optional(),
  type: z.enum(['image', 'video', 'audio', 'file']).optional(),
  previewUrl: z.string().max(240000).optional(),
  originalUrl: z.string().max(5000).optional(),
  dataUrl: z.string().max(240000).optional(),
  url: z.string().max(5000).optional(),
  base64Data: z.string().max(240000).optional(),
  fileUri: z.string().max(5000).optional(),
  duration: z.coerce.number().nonnegative().optional(),
  waveform: z.array(z.coerce.number()).max(64).optional(),
  isGif: z.boolean().optional(),
  gifMeta: z
    .object({
      frameCount: z.coerce.number().optional(),
      durationMs: z.coerce.number().optional(),
      hasAudio: z.boolean().optional(),
    })
    .optional(),
});

const syncGroundingLinkSchema = z.object({
  title: z.string().max(200).optional(),
  uri: z.string().max(1000),
});

export const syncPushSchema = z.object({
  source: z.enum(['web', 'android', 'backend']).default('android'),
  targetDatabaseId: safeDatabaseIdSchema.optional(),
  profile: z
    .object({
      displayName: z.string().max(100).optional(),
      photoURL: z.string().max(500).optional(),
      theme: z.enum(['light', 'dark', 'system']).optional(),
    })
    .optional(),
  settings: z
    .object({
      username: z.string().max(100).optional(),
      language: z.enum(['Indonesia', 'English']).optional(),
      tone: z.string().max(40).optional(),
      languageStyle: z.string().max(40).optional(),
      customPrompt: z.string().max(4000).optional(),
      theme: z.string().max(40).optional(),
      accentColor: z.string().max(40).optional(),
      darkMode: z.boolean().optional(),
      fontSize: z.enum(['kecil', 'normal', 'besar']).optional(),
      enterToSend: z.boolean().optional(),
      webSearchDefault: z.boolean().optional(),
      homepageSuggestions: z.boolean().optional(),
      voiceEnabled: z.boolean().optional(),
      voicePersona: z.string().max(40).optional(),
      geminiVoice: z.string().max(40).optional(),
      voiceLanguage: z.enum(['auto', 'id-ID', 'en-US']).optional(),
      speechSpeed: z.enum(['0.75x', '1x', '1.25x', '1.5x']).optional(),
      saveChatHistory: z.boolean().optional(),
      memoryEnabled: z.boolean().optional(),
      autoMemoryExtraction: z.boolean().optional(),
      userBio: z.string().max(2000).optional(),
      responsePreferences: z.string().max(2000).optional(),
      memorySummary: z.string().max(8000).optional(),
      memorySummaryUpdatedAt: z.string().max(60).optional(),
    })
    .optional(),
  conversations: z
    .array(
      z.object({
        id: safeFirestoreIdSchema,
        title: z.string().min(1).max(200),
        model: z.string().max(100).optional(),
        mode: z.string().max(50).optional(),
        archived: z.boolean().optional(),
      })
    )
    .max(50)
    .optional(),
  messages: z
    .array(
      z.object({
        id: safeFirestoreIdSchema,
        conversationId: safeFirestoreIdSchema,
        role: z.enum(['user', 'model', 'assistant', 'system']),
        content: z.string().max(50000).optional().default(''),
        text: z.string().max(50000).optional(),
        model: z.string().max(100).optional(),
        mode: z.string().max(50).optional(),
        imageUri: z.string().max(240000).optional(),
        videoUri: z.string().max(240000).optional(),
        thinkingProcess: z.string().max(50000).optional(),
        audioUri: z.string().max(50000).optional(),
        attachments: z.array(syncAttachmentSchema).max(10).optional(),
        files: z.array(syncAttachmentSchema).max(10).optional(),
        images: z.array(z.union([z.string().max(240000), syncAttachmentSchema])).max(10).optional(),
        videos: z.array(z.union([z.string().max(240000), syncAttachmentSchema])).max(10).optional(),
        groundingLinks: z.array(syncGroundingLinkSchema).max(20).optional(),
        createdAtIso: z.string().max(60).optional(),
      })
    )
    .max(200)
    .optional(),
  library: z
    .array(
      z.object({
        id: safeFirestoreIdSchema,
        title: z.string().min(1).max(200),
        category: z.enum(['images', 'documents', 'audio', 'bookmarked', 'chat-history', 'archive', 'formulas']),
        kind: z.enum(['image', 'chat', 'note']),
        type: z.string().max(100),
        date: z.string().max(60),
        size: z.string().max(40).optional(),
        previewUrl: z.string().max(220000).optional(),
        imageMediaKey: z.string().max(128).optional(),
        snippet: z.string().max(1000).optional(),
        badge: z.string().max(50).optional(),
        sourceConvId: z.string().max(128).optional(),
        sourceMessageId: z.string().max(128).optional(),
        model: z.string().max(100).optional(),
        mode: z.string().max(50).optional(),
        archivedMessages: z.array(z.record(z.string(), z.any())).max(200).optional(),
      })
    )
    .max(200)
    .optional(),
});

export const syncBridgeSchema = z.object({
  direction: z.enum(['bidirectional', 'web-to-android', 'android-to-web']).default('bidirectional'),
  webDatabaseId: safeDatabaseIdSchema.optional(),
  androidDatabaseId: safeDatabaseIdSchema.optional(),
  conversationId: safeFirestoreIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(60).optional().default(20),
});

export const syncDeleteSchema = z.object({
  source: z.enum(['web', 'android', 'backend']).default('web'),
  conversations: z.array(safeFirestoreIdSchema).max(200).optional(),
  messages: z
    .array(
      z.object({
        conversationId: safeFirestoreIdSchema,
        messageId: safeFirestoreIdSchema,
      })
    )
    .max(500)
    .optional(),
  library: z.array(safeFirestoreIdSchema).max(200).optional(),
});



