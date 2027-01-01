import React, { useState, useEffect, useRef, Suspense } from 'react';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider, useThemeActions } from './context/ThemeContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { Sidebar, type SidebarView } from './components/Sidebar.tsx';
import { ChatArea } from './components/ChatArea.tsx';
import { registerMariaWebMcpTools } from './lib/webMcp.ts';
import { analyzeMariaContext } from './lib/mariaContextAnalyzer.ts';
import type { GalleryImageRecord } from './components/ImagesArea.tsx';
import { authFetch } from './lib/security.ts';
import { readSavedThinkingEffort } from './components/ModelEffortSheet.tsx';

import { lazyWithRetry } from './lib/lazyRetry.ts';

const LibraryArea = lazyWithRetry(() =>
  import('./components/LibraryArea.tsx').then((m) => ({ default: m.LibraryArea }))
);
const DiscoverArea = lazyWithRetry(() =>
  import('./components/DiscoverArea.tsx').then((m) => ({ default: m.DiscoverArea }))
);
const NotebookArea = lazyWithRetry(() =>
  import('./components/NotebookArea.tsx').then((m) => ({ default: m.NotebookArea }))
);
const ImagesArea = lazyWithRetry(() =>
  import('./components/ImagesArea.tsx').then((m) => ({ default: m.ImagesArea }))
);
const ProjectsArea = lazyWithRetry(() =>
  import('./components/ProjectsArea.tsx').then((m) => ({ default: m.ProjectsArea }))
);
const PluginsArea = lazyWithRetry(() =>
  import('./components/PluginsArea.tsx').then((m) => ({ default: m.PluginsArea }))
);
const StudentsArea = lazyWithRetry(() =>
  import('./components/StudentsArea.tsx').then((m) => ({ default: m.StudentsArea }))
);
const SkillsArea = lazyWithRetry(() =>
  import('./components/SkillsArea.tsx').then((m) => ({ default: m.SkillsArea }))
);
const VideoArea = lazyWithRetry(() =>
  import('./components/VideoArea.tsx').then((m) => ({ default: m.VideoArea }))
);
const ScienceScoutModal = lazyWithRetry(() =>
  import('./components/ScienceScoutModal.tsx').then((m) => ({ default: m.ScienceScoutModal }))
);
const SettingsDashboard = lazyWithRetry(() =>
  import('./components/SettingsDashboard.tsx').then((m) => ({ default: m.SettingsDashboard }))
);
const TwoFactorModal = lazyWithRetry(() =>
  import('./components/TwoFactorModal.tsx').then((m) => ({ default: m.TwoFactorModal }))
);
const ImageStudioModal = lazyWithRetry(() =>
  import('./components/ImageStudioModal.tsx').then((m) => ({ default: m.ImageStudioModal }))
);
const MusicVoiceModal = lazyWithRetry(() =>
  import('./components/MusicVoiceModal.tsx').then((m) => ({ default: m.MusicVoiceModal }))
);
const CanvasCodeModal = lazyWithRetry(() =>
  import('./components/CanvasCodeModal.tsx').then((m) => ({ default: m.CanvasCodeModal }))
);
const MariaBrowserModal = lazyWithRetry(() =>
  import('./components/MariaBrowserModal.tsx').then((m) => ({ default: m.MariaBrowserModal }))
);
const MariaMapsModal = lazyWithRetry(() =>
  import('./components/MariaMapsModal.tsx').then((m) => ({ default: m.MariaMapsModal }))
);
const MariaPlusModal = lazyWithRetry(() =>
  import('./components/MariaPlusModal.tsx').then((m) => ({ default: m.MariaPlusModal }))
);
const MariaCompanionDock = lazyWithRetry(() =>
  import('./components/MariaCompanionDock.tsx').then((m) => ({ default: m.MariaCompanionDock }))
);
import { CookieConsentBanner } from './components/CookieConsentBanner.tsx';
import { Conversation, Message, AiMode, UserSettings, MediaAttachment } from './types/index.ts';
import { DEFAULT_SETTINGS, VOICE_PERSONAS, resolveEffectiveAccent } from './constants.ts';
import { speechService } from './lib/speechService.ts';
import { optimizeCookies, pruneLocalStorageBloat } from './lib/storageOptimizer.ts';
import { detectLaunchAction, executeLaunch, LaunchAction } from './lib/actionLauncher.ts';
import { isImageIntent, extractImagePrompt } from './lib/imageIntent.ts';
import { injectGroundingCitations } from './lib/formatUtils.ts';
import { buildClientDeviceTime } from './lib/timeUtils.ts';
import {
  getMediaBase64,
  getMediaFileUri,
  getMediaAnalysis,
  storeMediaFileUri,
  resolveOriginalBlob,
  resolveMediaBase64,
  readFileAsDataUrl,
  extractBase64,
  uploadMediaToGemini,
} from './lib/mediaUtils.ts';
let firestoreServicePromise: Promise<typeof import('./lib/firestoreService.ts')> | null = null;
const getFirestoreService = () => {
  if (!firestoreServicePromise) {
    firestoreServicePromise = import('./lib/firestoreService.ts');
  }
  return firestoreServicePromise;
};

let pluginsCatalogPromise: Promise<typeof import('./lib/pluginsCatalog.ts')> | null = null;
const getPluginsCatalog = () => {
  if (!pluginsCatalogPromise) {
    pluginsCatalogPromise = import('./lib/pluginsCatalog.ts');
  }
  return pluginsCatalogPromise;
};
import {
  LibraryItem,
  loadLibraryItems,
  upsertLibraryItem,
  removeLibraryItemLocal,
  mergeRemoteLibraryItems,
  markLibraryItemPending,
  markLibraryItemDeletedLocally,
  markChatImagesMoved,
  buildSavedImageItem,
  buildArchivedChatItem,
  subscribeLibrary,
} from './lib/libraryStore.ts';
import { userMemoryService } from './lib/userMemoryService.ts';
import {
  NotebookItem,
  ProjectItem,
  SkillItem,
  BUILTIN_SKILLS,
  loadCustomSkills,
  loadNotebooks,
  saveNotebooks,
} from './lib/workspaceStore.ts';
import {
  NetworkSnapshot,
  ConnectionUiStatus,
  OfflineOutboxItem,
  readBrowserConnection,
  probeServerLatency,
  computeNetworkMode,
  getAdaptiveProfile,
  queryNeedsLiveSearch,
  cacheConversationsLocally,
  loadCachedConversations,
  cacheMessagesLocally,
  loadCachedMessages,
  loadOfflineOutbox,
  enqueueOfflineOutboxItem,
  removeOfflineOutboxItem,
  removeCachedConversation,
} from './lib/networkAdaptive.ts';

function AppContent() {
  const { user } = useAuth();
  const { setTheme } = useThemeActions();
  const [activeConnectingAction, setActiveConnectingAction] = useState<LaunchAction | null>(null);

  // Enforce super-compact 1-byte micro cookies and clean storage on launch
  useEffect(() => {
    optimizeCookies();
    pruneLocalStorageBloat();
  }, []);

  // Navigation View State
  const [activeView, setActiveView] = useState<SidebarView>('chat');
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<ProjectItem | null>(null);

  // Conversations & Messages (+ cursor pagination)
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isConversationsLoading, setIsConversationsLoading] = useState(false);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [isLoadingMoreConversations, setIsLoadingMoreConversations] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  const [hasMoreLibraryItems, setHasMoreLibraryItems] = useState(false);
  const [isLoadingMoreLibraryItems, setIsLoadingMoreLibraryItems] = useState(false);

  const convCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const liveConversationsRef = useRef<Conversation[]>([]);
  const extraConversationsRef = useRef<Conversation[]>([]);
  const archivedOrDeletedConvIdsRef = useRef<Set<string>>(new Set());

  const msgCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const olderMessagesRef = useRef<Message[]>([]);

  const libCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const liveLibraryItemsRef = useRef<LibraryItem[]>([]);
  const extraLibraryItemsRef = useRef<LibraryItem[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [activeMode, setActiveMode] = useState<AiMode>('search');
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [manualSpyGuardAlert, setManualSpyGuardAlert] = useState(false);

  // Adaptive Network Quality, Request Phase & Offline Outbox Queue
  const [networkSnapshot, setNetworkSnapshot] = useState<NetworkSnapshot>(() => {
    const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    const browserInfo = readBrowserConnection();
    return {
      mode: computeNetworkMode(online, null, browserInfo),
      online,
      latencyMs: null,
      browserInfo,
      lastCheckedAt: Date.now(),
    };
  });
  const [aiRequestPhase, setAiRequestPhase] = useState<
    'idle' | 'waiting' | 'streaming' | 'reconnecting'
  >('idle');
  const [outboxItems, setOutboxItems] = useState<OfflineOutboxItem[]>(() => loadOfflineOutbox());
  const isFlushingOutboxRef = useRef(false);

  // Modals & Drawers - default closed so chat has full focus and hamburger menu is clean
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [hasMountedSidebar, setHasMountedSidebar] = useState<boolean>(false);
  useEffect(() => {
    if (isSidebarOpen && !hasMountedSidebar) {
      setHasMountedSidebar(true);
    }
  }, [isSidebarOpen, hasMountedSidebar]);
  const [isScienceScoutOpen, setIsScienceScoutOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [is2FAOpen, setIs2FAOpen] = useState(false);
  const [isCookiePrefsOpen, setIsCookiePrefsOpen] = useState(false);
  const [isImageStudioOpen, setIsImageStudioOpen] = useState(false);
  const [isMusicVoiceOpen, setIsMusicVoiceOpen] = useState(false);
  const [isCanvasCodeOpen, setIsCanvasCodeOpen] = useState(false);
  const [isBrowserOpen, setIsBrowserOpen] = useState(false);
  const [browserInitialUrl, setBrowserInitialUrl] = useState<string | null>(null);
  const [browserInitialQuery, setBrowserInitialQuery] = useState<string | null>(null);
  const [isMapsOpen, setIsMapsOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);
  const [isPlusModalOpen, setIsPlusModalOpen] = useState(false);
  const [studioBaseImage, setStudioBaseImage] = useState<string | null>(null);
  const [studioPrompt, setStudioPrompt] = useState<string>('');
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() => loadLibraryItems());
  const [globalToast, setGlobalToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showGlobalToast = (
    message: string,
    actionLabel?: string,
    onAction?: () => void
  ) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setGlobalToast({ message, actionLabel, onAction });
    toastTimerRef.current = setTimeout(() => {
      setGlobalToast(null);
    }, 4500);
  };

  // User Settings for TTS, voice, and preferences
  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const saved = localStorage.getItem('maria_settings');
      const parsed = saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
      if (saved && !localStorage.getItem('maria_enter_desktop_shift_v2')) {
        localStorage.setItem('maria_enter_desktop_shift_v2', '1');
        parsed.enterToSend = true;
        localStorage.setItem('maria_settings', JSON.stringify(parsed));
      }
      if (saved && !localStorage.getItem('maria_tone_style_default_v1')) {
        localStorage.setItem('maria_tone_style_default_v1', '1');
        let migrated = false;
        if (parsed.tone === 'Professional') {
          parsed.tone = 'Default';
          migrated = true;
        }
        if (parsed.languageStyle === 'Baku') {
          parsed.languageStyle = 'Default';
          migrated = true;
        }
        if (migrated) {
          localStorage.setItem('maria_settings', JSON.stringify(parsed));
        }
      }
      return parsed;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const settingsRef = useRef<UserSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const settingsCloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyingRemoteSettingsRef = useRef(false);
  const lastBridgeSyncAtRef = useRef<number>(0);
  const lastConvBridgeSyncRef = useRef<Record<string, number>>({});
  const syncWsNotifyRef = useRef<((scopes: string[]) => void) | null>(null);
  const webToAndroidPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressedDeletedMsgIdsRef = useRef<Map<string, number>>(new Map());
  const pendingCreatedMsgIdsRef = useRef<Map<string, number>>(new Map());

  const createClientDocId = (prefix: string = 'msg'): string =>
    `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const isGeminiFilesApiUri = (uri?: string): boolean => {
    if (typeof uri !== 'string') return false;
    const trimmed = uri.trim();
    return (
      /^https:\/\/generativelanguage\.googleapis\.com\//i.test(trimmed) ||
      trimmed.startsWith('gs://') ||
      /^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//i.test(trimmed)
    );
  };

  const triggerWebToAndroidSync = (
    convId?: string,
    scopes: string[] = ['conversations', 'messages']
  ) => {
    if (!user?.uid) return;
    const targetUid = user.uid;
    syncWsNotifyRef.current?.(scopes);
    if (webToAndroidPushTimerRef.current) {
      clearTimeout(webToAndroidPushTimerRef.current);
    }
    webToAndroidPushTimerRef.current = setTimeout(() => {
      getFirestoreService()
        .then((fs) => {
          fs.publishRtdbSyncPulse(targetUid, {
            scopes,
            ...(convId ? { conversationId: convId } : {}),
          }).catch(() => {});
          return fs.syncWithAndroidBridge({
            direction: 'web-to-android',
            ...(convId ? { conversationId: convId } : {}),
            limit: 40,
          });
        })
        .catch(() => {});
    }, 650);
  };

  const handleUpdateSettings = (patch: Partial<UserSettings>) => {
    const updated: UserSettings = { ...settingsRef.current, ...patch };
    if ('voiceEnabled' in patch) {
      updated.voiceResponses = Boolean(patch.voiceEnabled);
    }
    settingsRef.current = updated;
    setSettings(updated);
    try {
      localStorage.setItem('maria_settings', JSON.stringify(updated));
    } catch {}

    if (user?.uid && !applyingRemoteSettingsRef.current) {
      const targetUid = user.uid;
      if (settingsCloudSyncTimerRef.current) {
        clearTimeout(settingsCloudSyncTimerRef.current);
      }
      settingsCloudSyncTimerRef.current = setTimeout(() => {
        getFirestoreService()
          .then((fs) => fs.saveUserSettingsToCloud(targetUid, updated, 'web'))
          .catch(() => {});
      }, 1200);
    }
  };

  const deepExtractInFlightRef = useRef<boolean>(false);
  const lastDeepExtractAtRef = useRef<number>(0);
  const newFactsSinceSummaryRef = useRef<number>(0);

  const triggerDeepMemoryExtraction = (
    userText: string,
    assistantReply?: string,
    recentHistoryTurns?: Array<{ role: string; content: string }>
  ) => {
    const latestSettings = settingsRef.current;
    const cleanUserText = (userText || '').trim();
    if (latestSettings.memoryEnabled === false || latestSettings.autoMemoryExtraction === false) {
      return;
    }
    if (latestSettings.temporaryChat || latestSettings.saveChatHistory === false) {
      return;
    }

    const hasExplicitMemoryCue =
      /(?:tolong\s+ingat|ingat(?:kan)?\s+ya|inget(?:in)?\s+ya|catat\s+bahwa|jangan\s+lupa\s+bahwa|remember\s+that|don'?t\s+forget)/i.test(
        cleanUserText
      );
    const hasPersonalSignal =
      hasExplicitMemoryCue ||
      /(?:saya|aku|gue|gw|nama|panggil|tinggal|domisili|asal|kerja|profesi|usaha|kuliah|jurusan|suka|prefer|favorit|proyek|project|aplikasi|website|target|tujuan|hobi|umur|ulang\s*tahun|keluarga|i\s+am|i'm|my\s+name|live\s+in|work\s+as)/i.test(
        cleanUserText
      );

    if (!hasPersonalSignal || cleanUserText.length < 10) {
      return;
    }

    const nowMs = Date.now();
    if (!hasExplicitMemoryCue && nowMs - lastDeepExtractAtRef.current < 15_000) {
      return;
    }
    if (deepExtractInFlightRef.current) return;

    lastDeepExtractAtRef.current = nowMs;
    deepExtractInFlightRef.current = true;
    const existingSnapshot = userMemoryService
      .getMemories()
      .slice(0, 25)
      .map((m) => ({
        id: m.id,
        text: m.text.slice(0, 180),
        category: m.category,
        importance: m.importance,
      }));
    const activeName = resolveUserAccountName(user, latestSettings);

    authFetch('/api/memory-extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userMessage: cleanUserText.slice(0, 2400),
        assistantReply: (assistantReply || '').slice(0, 1000),
        recentHistory: (recentHistoryTurns || []).slice(-4).map((h) => ({
          role: h.role,
          content: String(h.content || '').slice(0, 260),
        })),
        existingMemories: existingSnapshot,
        userName: activeName,
        language: latestSettings.language || 'Indonesia',
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const outcome = userMemoryService.applyDeepExtractionResult({
          newMemories: Array.isArray(data.newMemories) ? data.newMemories : [],
          reinforceIds: Array.isArray(data.reinforceIds) ? data.reinforceIds : [],
        });
        newFactsSinceSummaryRef.current += outcome.addedCount + outcome.updatedCount;
        if (newFactsSinceSummaryRef.current >= 3) {
          newFactsSinceSummaryRef.current = 0;
          const allMems = userMemoryService.getMemories();
          authFetch('/api/memory-summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              memories: allMems.slice(0, 35).map((m) => ({ text: m.text.slice(0, 180), category: m.category })),
              userName: activeName,
              language: latestSettings.language || 'Indonesia',
            }),
          })
            .then((sr) => (sr.ok ? sr.json() : null))
            .then((sData) => {
              if (!sData) return;
              const sections = Array.isArray(sData.sections) ? sData.sections : undefined;
              const summaryText =
                typeof sData.summaryText === 'string' && sData.summaryText.trim()
                  ? sData.summaryText.trim()
                  : undefined;
              if (sections || summaryText) {
                handleUpdateSettings({
                  ...(sections ? { memorySummarySections: sections } : {}),
                  ...(summaryText ? { memorySummary: summaryText } : {}),
                  memorySummaryUpdatedAt: new Date().toISOString(),
                });
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        deepExtractInFlightRef.current = false;
      });
  };

  const resolvedPlanTier: 'free' | 'plus' | 'pro' | 'ultra' = (() => {
    if (!settings.isPlus) return 'free';
    if (settings.plusPlan === 'ultra' || settings.plusPlan === 'go') return 'ultra';
    if (settings.plusPlan === 'plus' || settings.plusPlan === 'pro') {
      return settings.plusPlan;
    }
    return 'plus';
  })();

  const handleSelectPlan = (
    plan: 'free' | 'plus' | 'pro' | 'ultra',
    proMultiplier?: 100 | 200 | 500
  ) => {
    const active = plan !== 'free';
    const nextMultiplier = proMultiplier || settingsRef.current.proMultiplier || 100;
    if (active) {
      try {
        localStorage.setItem(
          'maria_subscription_backup',
          JSON.stringify({ plan, proMultiplier: nextMultiplier, updatedAt: Date.now() })
        );
      } catch {}
    }
    handleUpdateSettings({
      isPlus: active,
      plusPlan: plan,
      proMultiplier: nextMultiplier,
    });
  };

  const handleTogglePlus = (active: boolean) => {
    handleSelectPlan(active ? 'plus' : 'free');
  };

  // Apply Accent Color & Speech Dictionary dynamically whenever settings change
  useEffect(() => {
    const foundAccent = resolveEffectiveAccent(
      settings.accentColor,
      Boolean(settings.isPlus)
    );
    document.documentElement.style.setProperty('--maria-accent', foundAccent.hex);
    document.documentElement.style.setProperty(
      '--maria-accent-fill',
      foundAccent.gradient || 'none'
    );
    speechService.setDictionary(settings.speechDictionary || []);
  }, [settings.accentColor, settings.isPlus, settings.speechDictionary]);

  const resolveUserAccountName = (
    activeUser: typeof user,
    cfg: UserSettings
  ): string => {
    const accountName = activeUser?.displayName?.trim();
    if (accountName) return accountName;
    const emailHandle = activeUser?.email?.split('@')[0]?.trim();
    if (emailHandle) return emailHandle;
    const customName = cfg.username?.trim();
    if (
      customName &&
      customName.toLowerCase() !== 'user' &&
      customName.toLowerCase() !== 'pengguna'
    ) {
      return customName;
    }
    return '';
  };

  const shouldAllowEmojis = (cfg: UserSettings): boolean => {
    return Boolean(
      cfg.customPrompt?.trim() ||
        cfg.languageStyle === 'Gaul' ||
        cfg.languageStyle === 'Santai' ||
        cfg.tone === 'Friendly' ||
        cfg.tone === 'Casual' ||
        cfg.tone === 'Creative' ||
        cfg.personalityEnthusiasm
    );
  };

  const buildSettingsSystemAddendum = (
    cfg: UserSettings,
    project: ProjectItem | null = activeProject
  ): string => {
    const toneGuides: Record<string, string> = {
      Default: 'Seimbang, natural, jelas, dan adaptif mengikuti konteks serta gaya bicara pengguna.',
      Professional: 'Profesional, jelas, objektif, dan terstruktur.',
      Friendly: 'Ramah, akrab, komunikatif, dan mudah didekati.',
      Casual: 'Santai, rileks, mengalir natural seperti obrolan sehari-hari tanpa kaku.',
      Creative: 'Ekspresif, imajinatif, penuh ide segar dan analogi menarik.',
      Academic: 'Analitis, mendalam, sistematis, dan berlandaskan logika ilmiah.',
      Warm: 'Hangat, empatik, penuh perhatian, dan menenangkan.',
      Technical: 'Presisi, teknis, fokus detail implementasi dan terminologi akurat.',
      Minimalist: 'Sangat ringkas, hemat kata, langsung ke inti tanpa basa-basi.',
    };

    const styleGuides: Record<string, string> = {
      Default: 'Bahasa alami dan luwes mengikuti bahasa serta sapaan pengguna (tidak terlalu kaku maupun terlalu slang).',
      Baku: 'Bahasa Indonesia baku dan rapi (gunakan sapaan "Saya" dan "Anda").',
      Santai: 'Bahasa sehari-hari yang luwes dan akrab (gunakan sapaan "aku/kamu" secara natural).',
      Gaul: 'Bahasa anak muda Indonesia yang ekspresif dan santai (boleh memakai "gue/lo" atau partikel santai seperti "nih, sih, dong, wkwk" jika cocok).',
      Puitis: 'Bahasa yang indah, berirama, dan kaya metafora.',
      Teknis: 'Gaya dokumentasi teknis/engineering yang lugas, to-the-point, dan akurat.',
    };

    const parts: string[] = [];

    if (project) {
      parts.push(
        `KONTEKS WORKSPACE PROYEK AKTIF ("${project.name}"):\n- Instruksi Proyek: ${project.customInstruction}${
          project.contextNotes ? `\n- Catatan Konteks Proyek: ${project.contextNotes}` : ''
        }`
      );
    }

    if (cfg.customPrompt?.trim()) {
      parts.push(
        `INSTRUKSI KEPRIBADIAN & PROMPT KHUSUS PENGGUNA (WAJIB DIPATUHI 100%, MENGGANTIKAN GAYA BAWAAN BILA BERBEDA):\n${cfg.customPrompt.trim()}`
      );
    }

    if (Array.isArray(cfg.enabledSkillIds) && cfg.enabledSkillIds.length > 0) {
      const availableSkills = [...loadCustomSkills(), ...BUILTIN_SKILLS];
      const activeSkills = availableSkills.filter((s) =>
        cfg.enabledSkillIds!.includes(s.id)
      );
      if (activeSkills.length > 0) {
        parts.push(
          `SKILL AKTIF MARIA (TERAPKAN OTOMATIS DALAM RESPON):\n${activeSkills
            .map((s) => `- ${s.name}: ${s.promptTemplate}`)
            .join('\n')}`
        );
      }
    }

    if (cfg.tone) {
      parts.push(`- Gaya / Nada Respon Utama (${cfg.tone}): ${toneGuides[cfg.tone] || cfg.tone}`);
    }
    if (cfg.languageStyle) {
      parts.push(`- Gaya Bahasa & Sapaan (${cfg.languageStyle}): ${styleGuides[cfg.languageStyle] || cfg.languageStyle}`);
    }
    if (cfg.regionalLanguage?.trim() && cfg.regionalLanguage !== 'Tidak ada') {
      parts.push(`- Sentuhan Bahasa Daerah: ${cfg.regionalLanguage.trim()}`);
    }
    if (cfg.language === 'English') {
      parts.push('- Bahasa Antarmuka & Respon: English (US) kecuali pengguna menulis dalam Bahasa Indonesia.');
    }
    if (cfg.userBio?.trim()) {
      parts.push(`- Profil & Konteks Pengguna (dari Pengaturan): ${cfg.userBio.trim()}`);
    }
    if (cfg.responsePreferences?.trim()) {
      parts.push(`- Preferensi Format & Gaya Respon Pengguna: ${cfg.responsePreferences.trim()}`);
    }
    if (cfg.fastAnswers) {
      parts.push('- Mode Jawaban Cepat: Berikan jawaban ringkas, padat, langsung ke poin utama.');
    }
    if (cfg.autonomousMode) {
      parts.push(
        `MODE OTONOM TERKONTROL (AGENTIC PROBLEM-SOLVING):
- Inisiatif & Pemecahan Masalah Mandiri: Saat menghadapi masalah kompleks atau instruksi singkat, pecah tujuan menjadi sub-masalah nyata, cari fakta/referensi pendukung lebih dulu via pencarian atau konektor aktif bila perlu, dan susun solusi utuh siap pakai tanpa menunggu dituntun langkah demi langkah.
- Pengambilan Keputusan Tegas & Aman: Jika ada beberapa opsi teknis/strategi berisiko rendah, langsung ambil keputusan terbaik beserta alasan ringkasnya daripada melempar pertanyaan balik yang tidak perlu.
- Verifikasi Mandiri: Evaluasi ulang logika, potensi error, edge-case, dan celah solusi sebelum menyampaikan jawaban akhir.
- Batas Kontrol Keamanan (Guardrails): Untuk aksi sensitif, penghapusan permanen, atau perubahan eksternal berisiko tinggi, jelaskan rencana Anda dan minta persetujuan pengguna terlebih dahulu; tetap jujur bahwa Anda adalah agen perangkat lunak cerdas (bukan kesadaran biologis manusia).`
      );
    }
    if (cfg.personalityWarmth === false) {
      parts.push('- Kehangatan: Netral dan objektif, minim basa-basi emosional.');
    } else {
      parts.push('- Kehangatan: Tunjukkan kehangatan dan empati yang wajar sesuai kepribadian.');
    }
    if (cfg.personalityEnthusiasm) {
      parts.push('- Antusiasme: Berikan respon yang antusias, ekspresif, dan bersemangat.');
    }
    if (cfg.personalityStructured === false) {
      parts.push('- Format Jawaban: Utamakan paragraf naratif yang mengalir tanpa terlalu banyak daftar bullet.');
    } else if (!cfg.customPrompt?.trim() && cfg.languageStyle !== 'Gaul' && cfg.languageStyle !== 'Santai') {
      parts.push('- Format Jawaban: Gunakan judul bagian atau daftar poin terstruktur bila penjelasan panjang.');
    }
    if (cfg.reduceSensitiveContent) {
      parts.push('- Filter Keamanan Konten (Safety): Hindari pembahasan topik sensitif, kekerasan eksplisit, atau konten berisiko tinggi.');
    }

    return parts.join('\n');
  };

  // Keep settings synchronized across external browser tabs
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'maria_settings' && e.newValue) {
        try {
          setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(e.newValue) });
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Adaptive Network Monitoring (browser connection API + lightweight /api/ping latency probe)
  useEffect(() => {
    let mounted = true;

    const refreshNetwork = async () => {
      const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      const browserInfo = readBrowserConnection();
      if (!online) {
        if (!mounted) return;
        setNetworkSnapshot({
          mode: 'offline',
          online: false,
          latencyMs: null,
          browserInfo,
          lastCheckedAt: Date.now(),
        });
        return;
      }

      const probe = await probeServerLatency(4000);
      if (!mounted) return;
      const nowOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      setNetworkSnapshot({
        mode: computeNetworkMode(nowOnline, probe.latencyMs, browserInfo, !probe.ok),
        online: nowOnline,
        latencyMs: probe.latencyMs,
        browserInfo,
        lastCheckedAt: Date.now(),
      });
    };

    refreshNetwork();
    const interval = setInterval(refreshNetwork, 45000);

    const onOnline = () => {
      refreshNetwork();
    };
    const onOffline = () => {
      setNetworkSnapshot((prev) => ({
        ...prev,
        online: false,
        mode: 'offline',
        lastCheckedAt: Date.now(),
      }));
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const navConn =
      typeof navigator !== 'undefined'
        ? (navigator as any).connection ||
          (navigator as any).mozConnection ||
          (navigator as any).webkitConnection
        : null;
    navConn?.addEventListener?.('change', refreshNetwork);

    return () => {
      mounted = false;
      clearInterval(interval);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      navConn?.removeEventListener?.('change', refreshNetwork);
    };
  }, []);

  // Local state messages for guest / unauthenticated preview
  const [guestMessages, setGuestMessages] = useState<Message[]>([]);
  const guestMessagesRef = useRef<Message[]>([]);
  useEffect(() => {
    guestMessagesRef.current = guestMessages;
  }, [guestMessages]);

  const activeConvIdRef = useRef<string | null>(activeConvId);
  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  const prevSubscribedConvRef = useRef<{ uid: string | null; convId: string | null }>({
    uid: null,
    convId: null,
  });

  // 1. Sync User Profile Theme from Firestore once per login (never overwrite user selection)
  const syncedThemeUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.uid) {
      syncedThemeUidRef.current = null;
      return;
    }
    if (syncedThemeUidRef.current === user.uid) return;
    syncedThemeUidRef.current = user.uid;

    const themeBeforeFetch = localStorage.getItem('maria_theme');
    getFirestoreService()
      .then((fs) => fs.getUserProfile(user.uid))
      .then((profile) => {
        const themeNow = localStorage.getItem('maria_theme');
        if (profile?.theme && themeNow === themeBeforeFetch) {
          setTheme(profile.theme);
        }
      })
      .catch((err) => {
        console.warn('Could not sync user profile theme:', err);
      });
  }, [user?.uid, setTheme]);

  const mergeConversationPages = (
    liveList: Conversation[],
    extraList: Conversation[]
  ): Conversation[] => {
    const seen = new Set<string>();
    const merged: Conversation[] = [];
    for (const c of liveList) {
      if (archivedOrDeletedConvIdsRef.current.has(c.id) || seen.has(c.id)) continue;
      seen.add(c.id);
      merged.push(c);
    }
    for (const c of extraList) {
      if (archivedOrDeletedConvIdsRef.current.has(c.id) || seen.has(c.id)) continue;
      seen.add(c.id);
      merged.push(c);
    }
    return merged;
  };

  // 2. Sync per-user memory namespace & Subscribe to User's Firestore Conversations
  const lastAuthUidRef = useRef<string | null>(null);
  useEffect(() => {
    const nextUid = user?.uid || null;
    userMemoryService.setActiveUser(nextUid);

    if (lastAuthUidRef.current !== null && lastAuthUidRef.current !== nextUid) {
      activeConvIdRef.current = null;
      setActiveConvId(null);
      setMessages([]);
      setGuestMessages([]);
    }
    lastAuthUidRef.current = nextUid;

    convCursorRef.current = null;
    liveConversationsRef.current = [];
    extraConversationsRef.current = [];
    archivedOrDeletedConvIdsRef.current.clear();
    setHasMoreConversations(false);
    setIsLoadingMoreConversations(false);

    if (!user) {
      activeConvIdRef.current = null;
      setConversations([]);
      setActiveConvId(null);
      setIsConversationsLoading(false);
      return;
    }

    const cachedConvs = loadCachedConversations(user.uid);
    if (cachedConvs.length > 0) {
      setConversations((prev) => (prev.length === 0 ? cachedConvs : prev));
      setIsConversationsLoading(false);
    } else {
      setIsConversationsLoading(true);
    }

    let active = true;
    let unsubscribe = () => {};
    getFirestoreService()
      .then((fs) => {
        if (!active) return;
        unsubscribe = fs.subscribeConversations(
          user.uid,
          (convs, meta) => {
            liveConversationsRef.current = convs;
            if (extraConversationsRef.current.length === 0 && meta) {
              convCursorRef.current = meta.lastDoc;
              setHasMoreConversations(Boolean(meta.hasMore && meta.lastDoc));
            }
            const combined = mergeConversationPages(convs, extraConversationsRef.current);
            setConversations(combined);
            setIsConversationsLoading(false);
            cacheConversationsLocally(user.uid, combined);
          },
          (err) => {
            setIsConversationsLoading(false);
            console.warn('Conversations Firestore sync fallback:', err);
          }
        );
      })
      .catch((err) => {
        setIsConversationsLoading(false);
        console.warn('Conversations Firestore sync init warning:', err);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [user]);

  // 2a. Cloud-Synchronized User Long-Term Memories (Firestore <-> Local Memory Service)
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) {
      userMemoryService.setCloudSyncAdapter(null);
      return;
    }

    let active = true;
    let hasDoneInitialMerge = false;
    let unsubscribeMemories = () => {};

    userMemoryService.setCloudSyncAdapter({
      onUpsert: (memory) => {
        getFirestoreService()
          .then((fs) => fs.saveUserMemoryToCloud(uid, memory))
          .catch(() => {});
      },
      onDelete: (memoryId) => {
        getFirestoreService()
          .then((fs) => fs.deleteUserMemoryFromCloud(uid, memoryId))
          .catch(() => {});
      },
      onClear: () => {
        getFirestoreService()
          .then((fs) => fs.clearUserMemoriesFromCloud(uid))
          .catch(() => {});
      },
    });

    getFirestoreService()
      .then((fs) => {
        if (!active) return;
        unsubscribeMemories = fs.subscribeUserMemories(
          uid,
          (cloudMemories) => {
            if (!active) return;
            const { localOnlyToPush } = userMemoryService.mergeFromCloud(cloudMemories);
            if (!hasDoneInitialMerge) {
              hasDoneInitialMerge = true;
              if (localOnlyToPush.length > 0) {
                fs.batchSyncUserMemoriesToCloud(uid, localOnlyToPush).catch(() => {});
              }
            }
          },
          (err) => {
            console.warn('Cloud memories sync notice:', err);
          }
        );
      })
      .catch((err) => {
        console.warn('Cloud memories init warning:', err);
      });

    return () => {
      active = false;
      userMemoryService.setCloudSyncAdapter(null);
      unsubscribeMemories();
    };
  }, [user?.uid]);

  const handleLoadMoreConversations = async () => {
    if (!user?.uid || isLoadingMoreConversations || !convCursorRef.current) return;
    setIsLoadingMoreConversations(true);
    try {
      const fs = await getFirestoreService();
      const res = await fs.loadMoreConversations(user.uid, convCursorRef.current, 30);
      convCursorRef.current = res.lastDoc;
      setHasMoreConversations(Boolean(res.hasMore && res.lastDoc));
      if (res.items.length > 0) {
        const existingIds = new Set(extraConversationsRef.current.map((c) => c.id));
        for (const item of res.items) {
          if (!existingIds.has(item.id) && !archivedOrDeletedConvIdsRef.current.has(item.id)) {
            extraConversationsRef.current.push(item);
            existingIds.add(item.id);
          }
        }
        const combined = mergeConversationPages(
          liveConversationsRef.current,
          extraConversationsRef.current
        );
        setConversations(combined);
        cacheConversationsLocally(user.uid, combined);
      }
    } catch (err) {
      console.warn('Load more conversations warning:', err);
    } finally {
      setIsLoadingMoreConversations(false);
    }
  };

  // 2b. Sync Persistent Maria Library (local cache + Firestore cloud sync)
  useEffect(() => {
    setLibraryItems(loadLibraryItems());
    const unsubLocal = subscribeLibrary(() => {
      setLibraryItems(loadLibraryItems());
    });

    libCursorRef.current = null;
    liveLibraryItemsRef.current = [];
    extraLibraryItemsRef.current = [];
    setHasMoreLibraryItems(false);
    setIsLoadingMoreLibraryItems(false);

    if (!user?.uid) {
      return () => unsubLocal();
    }

    let active = true;
    let unsubCloud = () => {};
    getFirestoreService()
      .then((fs) => {
        if (!active) return;
        unsubCloud = fs.subscribeLibraryItems(
          user.uid,
          (remoteItems, meta) => {
            liveLibraryItemsRef.current = remoteItems;
            if (extraLibraryItemsRef.current.length === 0 && meta) {
              libCursorRef.current = meta.lastDoc;
              setHasMoreLibraryItems(Boolean(meta.hasMore && meta.lastDoc));
            }
            const seen = new Set(remoteItems.map((it) => it.id));
            const combined = [
              ...remoteItems,
              ...extraLibraryItemsRef.current.filter((it) => !seen.has(it.id)),
            ];
            const merged = mergeRemoteLibraryItems(combined, user.uid);
            setLibraryItems(merged);
          },
          (err) => {
            console.warn('Library Firestore sync warning:', err);
          }
        );
      })
      .catch((err) => {
        console.warn('Library Firestore init warning:', err);
      });

    return () => {
      active = false;
      unsubLocal();
      unsubCloud();
    };
  }, [user?.uid]);

  const handleLoadMoreLibraryItems = async () => {
    if (!user?.uid || isLoadingMoreLibraryItems || !libCursorRef.current) return;
    setIsLoadingMoreLibraryItems(true);
    try {
      const fs = await getFirestoreService();
      const res = await fs.loadMoreLibraryItems(user.uid, libCursorRef.current, 30);
      libCursorRef.current = res.lastDoc;
      setHasMoreLibraryItems(Boolean(res.hasMore && res.lastDoc));
      if (res.items.length > 0) {
        const existingIds = new Set(extraLibraryItemsRef.current.map((it) => it.id));
        for (const item of res.items) {
          if (!existingIds.has(item.id)) {
            extraLibraryItemsRef.current.push(item);
            existingIds.add(item.id);
          }
        }
        const liveIds = new Set(liveLibraryItemsRef.current.map((it) => it.id));
        const combined = [
          ...liveLibraryItemsRef.current,
          ...extraLibraryItemsRef.current.filter((it) => !liveIds.has(it.id)),
        ];
        const merged = mergeRemoteLibraryItems(combined, user.uid);
        setLibraryItems(merged);
      }
    } catch (err) {
      console.warn('Load more library items warning:', err);
    } finally {
      setIsLoadingMoreLibraryItems(false);
    }
  };

  // 2c. Live Cross-Platform User Settings Sync & Two-Way Android Database Bridge
  useEffect(() => {
    if (!user?.uid) {
      if (settingsCloudSyncTimerRef.current) {
        clearTimeout(settingsCloudSyncTimerRef.current);
        settingsCloudSyncTimerRef.current = null;
      }
      return;
    }

    let active = true;
    let unsubSettings = () => {};
    let unsubRtdbPulse = () => {};
    let removeFocusListeners = () => {};
    let wsHandle: { notifySync: (scopes: string[]) => void; close: () => void } | null = null;
    let wsPullTimer: ReturnType<typeof setTimeout> | null = null;
    let lastWsPullAt = 0;
    const currentUid = user.uid;

    getFirestoreService()
      .then((fs) => {
        if (!active) return;

        unsubSettings = fs.subscribeUserSettingsSync(
          currentUid,
          (remotePatch) => {
            if (!active) return;
            const current = settingsRef.current;
            const hasDiff = Object.entries(remotePatch).some(
              ([k, v]) => v !== undefined && (current as any)[k] !== v
            );
            if (!hasDiff) return;

            applyingRemoteSettingsRef.current = true;
            const merged: UserSettings = { ...current, ...remotePatch };
            settingsRef.current = merged;
            setSettings(merged);
            try {
              localStorage.setItem('maria_settings', JSON.stringify(merged));
            } catch {}
            queueMicrotask(() => {
              applyingRemoteSettingsRef.current = false;
            });
          },
          (err) => {
            console.warn('Settings cloud sync warning:', err);
          }
        );

        const triggerBridgePull = (force: boolean = false) => {
          if (!active) return;
          const now = Date.now();
          if (!force && now - lastBridgeSyncAtRef.current < 12000) return;
          lastBridgeSyncAtRef.current = now;
          const activeId = activeConvIdRef.current;
          fs.syncWithAndroidBridge({
            direction: force ? 'bidirectional' : 'android-to-web',
            ...(activeId && activeId !== 'guest_conv' ? { conversationId: activeId } : {}),
            limit: 40,
          }).catch(() => {});
        };

        const scheduleRealtimePull = () => {
          if (!active) return;
          const now = Date.now();
          if (now - lastWsPullAt < 1500) return;
          if (wsPullTimer) clearTimeout(wsPullTimer);
          wsPullTimer = setTimeout(() => {
            if (!active) return;
            lastWsPullAt = Date.now();
            const activeId = activeConvIdRef.current;
            fs.syncWithAndroidBridge({
              direction: 'android-to-web',
              ...(activeId && activeId !== 'guest_conv' ? { conversationId: activeId } : {}),
              limit: 40,
            }).catch(() => {});
          }, 300);
        };

        wsHandle = fs.connectRealtimeSyncSocket((event) => {
          if (!active || event.source === 'web') return;
          scheduleRealtimePull();
        });
        syncWsNotifyRef.current = wsHandle.notifySync;

        unsubRtdbPulse = fs.subscribeRtdbSyncPulse(currentUid, (pulse) => {
          if (!active || pulse.source === 'web') return;
          scheduleRealtimePull();
        });

        triggerBridgePull(true);

        const onFocusOrVisible = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          triggerBridgePull(false);
        };
        if (typeof window !== 'undefined') {
          window.addEventListener('focus', onFocusOrVisible);
          document.addEventListener('visibilitychange', onFocusOrVisible);
          removeFocusListeners = () => {
            window.removeEventListener('focus', onFocusOrVisible);
            document.removeEventListener('visibilitychange', onFocusOrVisible);
          };
        }
      })
      .catch((err) => {
        console.warn('Cross-platform settings sync init warning:', err);
      });

    return () => {
      active = false;
      unsubSettings();
      unsubRtdbPulse();
      removeFocusListeners();
      syncWsNotifyRef.current = null;
      if (wsPullTimer) {
        clearTimeout(wsPullTimer);
        wsPullTimer = null;
      }
      if (webToAndroidPushTimerRef.current) {
        clearTimeout(webToAndroidPushTimerRef.current);
        webToAndroidPushTimerRef.current = null;
      }
      wsHandle?.close();
      if (settingsCloudSyncTimerRef.current) {
        clearTimeout(settingsCloudSyncTimerRef.current);
        settingsCloudSyncTimerRef.current = null;
      }
    };
  }, [user?.uid]);

  // 3. Subscribe to Active Conversation Messages (bounded page + load-older cursor)
  useEffect(() => {
    const prevCtx = prevSubscribedConvRef.current;

    msgCursorRef.current = null;
    olderMessagesRef.current = [];
    setHasOlderMessages(false);
    setIsLoadingOlderMessages(false);

    if (!user) {
      if (prevCtx.uid !== null) {
        setMessages(guestMessagesRef.current);
      }
      setIsMessagesLoading(false);
      prevSubscribedConvRef.current = { uid: null, convId: null };
      return;
    }

    if (!activeConvId) {
      // Switching from an existing conversation back to New Chat already clears messages in handleNewConversation;
      // Do NOT clear messages here so Temporary Chat & saveChatHistory=false sessions keep their live messages.
      setIsMessagesLoading(false);
      prevSubscribedConvRef.current = { uid: user.uid, convId: null };
      return;
    }

    const cachedForConv = loadCachedMessages(activeConvId);
    if (prevCtx.convId && prevCtx.convId !== activeConvId) {
      setMessages(cachedForConv);
      setIsMessagesLoading(cachedForConv.length === 0);
    } else if (!prevCtx.convId && activeConvId) {
      if (cachedForConv.length > 0) {
        setMessages((prev) => (prev.length === 0 ? cachedForConv : prev));
        setIsMessagesLoading(false);
      } else {
        setIsMessagesLoading(true);
      }
    }
    prevSubscribedConvRef.current = { uid: user.uid, convId: activeConvId };

    const getMessageMillis = (ts: any): number => {
      if (!ts) return Date.now();
      if (ts instanceof Date) return ts.getTime();
      if (typeof ts?.toDate === 'function') return ts.toDate().getTime();
      if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
      return Date.now();
    };

    let active = true;
    let unsubscribe = () => {};
    getFirestoreService()
      .then((fs) => {
        if (!active) return;
        if (activeConvId !== 'guest_conv') {
          const now = Date.now();
          if (now - (lastConvBridgeSyncRef.current[activeConvId] || 0) > 8000) {
            lastConvBridgeSyncRef.current[activeConvId] = now;
            fs.syncWithAndroidBridge({
              direction: 'android-to-web',
              conversationId: activeConvId,
              limit: 25,
            }).catch(() => {});
          }
        }
        unsubscribe = fs.subscribeMessages(
          activeConvId,
          (msgs, meta) => {
            setIsMessagesLoading(false);
            if (olderMessagesRef.current.length === 0 && meta) {
              msgCursorRef.current = meta.oldestDoc;
              setHasOlderMessages(Boolean(meta.hasMoreOlder && meta.oldestDoc));
            }
            setMessages((prev) => {
              const now = Date.now();
              for (const [id, exp] of suppressedDeletedMsgIdsRef.current.entries()) {
                if (exp <= now) suppressedDeletedMsgIdsRef.current.delete(id);
              }
              for (const [id, exp] of pendingCreatedMsgIdsRef.current.entries()) {
                if (exp <= now) pendingCreatedMsgIdsRef.current.delete(id);
              }

              const seenIds = new Set<string>();
              const merged: Message[] = [];
              const liveIds = new Set(msgs.map((m) => m.id));

              for (const oldM of olderMessagesRef.current) {
                if (oldM.conversationId !== activeConvId) continue;
                if (liveIds.has(oldM.id)) continue;
                if (suppressedDeletedMsgIdsRef.current.has(oldM.id)) continue;
                if (seenIds.has(oldM.id)) continue;
                seenIds.add(oldM.id);
                merged.push(oldM);
              }

              for (const m of msgs) {
                if (suppressedDeletedMsgIdsRef.current.has(m.id)) continue;
                if (seenIds.has(m.id)) continue;
                pendingCreatedMsgIdsRef.current.delete(m.id);
                seenIds.add(m.id);
                merged.push(m);
              }

              for (const localMsg of prev) {
                if (localMsg.conversationId !== activeConvId) continue;
                if (suppressedDeletedMsgIdsRef.current.has(localMsg.id)) continue;
                if (seenIds.has(localMsg.id)) continue;

                const isPendingCreated = pendingCreatedMsgIdsRef.current.has(localMsg.id);
                const isOptimisticOrStreaming =
                  isPendingCreated ||
                  localMsg.isStreaming ||
                  localMsg.isIncomplete ||
                  localMsg.isQueuedOffline ||
                  localMsg.id.startsWith('usr_') ||
                  localMsg.id.startsWith('ai_') ||
                  localMsg.id.startsWith('err_');
                if (!isOptimisticOrStreaming) continue;

                const createdMs =
                  localMsg.createdAt instanceof Date ? localMsg.createdAt.getTime() : 0;
                const isRecent = createdMs > 0 && now - createdMs < 25000;
                if (
                  !isPendingCreated &&
                  !localMsg.isStreaming &&
                  !localMsg.isIncomplete &&
                  !localMsg.isQueuedOffline &&
                  !isRecent
                ) {
                  continue;
                }

                const normalizedLocal = (localMsg.content || '').trim();
                const alreadySyncedInMerged =
                  normalizedLocal.length > 0 &&
                  merged.some((m) => {
                    if (m.role !== localMsg.role) return false;
                    if ((m.content || '').trim() !== normalizedLocal) return false;
                    const remoteMs = getMessageMillis(m.createdAt);
                    return Math.abs(remoteMs - (createdMs || now)) < 30000;
                  });

                if (!alreadySyncedInMerged) {
                  seenIds.add(localMsg.id);
                  merged.push(localMsg);
                }
              }
              cacheMessagesLocally(activeConvId, merged);
              return merged;
            });
          },
          (err) => {
            setIsMessagesLoading(false);
            console.warn('Messages Firestore sync fallback:', err);
          }
        );
      })
      .catch((err) => {
        setIsMessagesLoading(false);
        console.warn('Messages Firestore init warning:', err);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.uid, activeConvId]);

  const handleLoadOlderMessages = async () => {
    if (
      !user?.uid ||
      !activeConvId ||
      activeConvId === 'guest_conv' ||
      isLoadingOlderMessages ||
      !msgCursorRef.current
    ) {
      return;
    }
    const targetConvId = activeConvId;
    setIsLoadingOlderMessages(true);
    try {
      const fs = await getFirestoreService();
      const res = await fs.loadOlderMessages(targetConvId, msgCursorRef.current, 40);
      if (activeConvIdRef.current !== targetConvId) return;
      msgCursorRef.current = res.oldestDoc;
      setHasOlderMessages(Boolean(res.hasMore && res.oldestDoc));
      if (res.items.length > 0) {
        const cleanOlder = res.items.filter((m) => !suppressedDeletedMsgIdsRef.current.has(m.id));
        const existingOlderIds = new Set(olderMessagesRef.current.map((m) => m.id));
        const newlyFetched = cleanOlder.filter((m) => !existingOlderIds.has(m.id));
        olderMessagesRef.current = [...newlyFetched, ...olderMessagesRef.current];

        setMessages((prev) => {
          const prevIds = new Set(prev.map((m) => m.id));
          const toPrepend = newlyFetched.filter((m) => !prevIds.has(m.id));
          if (toPrepend.length === 0) return prev;
          const next = [...toPrepend, ...prev];
          cacheMessagesLocally(targetConvId, next);
          return next;
        });
      }
    } catch (err) {
      console.warn('Load older messages warning:', err);
    } finally {
      setIsLoadingOlderMessages(false);
    }
  };

  // Persist active conversation messages locally so offline reloads keep chat history readable
  useEffect(() => {
    if (!activeConvId || messages.length === 0) return;
    if (messages.some((m) => m.isStreaming)) return;
    cacheMessagesLocally(activeConvId, messages);
  }, [activeConvId, messages]);

  const reconcileLocalMessageId = (localId: string, savedId: string) => {
    if (!savedId || localId === savedId) return;
    setMessages((prev) => {
      const hasSaved = prev.some((m) => m.id === savedId);
      if (hasSaved) {
        return prev.filter((m) => m.id !== localId);
      }
      return prev.map((m) =>
        m.id === localId ? { ...m, id: savedId, isStreaming: false } : m
      );
    });
  };

  const appendSavedCloudMessage = (savedId: string, fallbackMsg: Message) => {
    setMessages((prev) =>
      prev.some((m) => m.id === savedId)
        ? prev
        : [...prev, { ...fallbackMsg, id: savedId }]
    );
  };

  const activeConversation =
    conversations.find((c) => c.id === activeConvId) || null;

  // Handler: Start New Conversation
  const handleNewConversation = () => {
    activeConvIdRef.current = null;
    setActiveConvId(null);
    setGuestMessages([]);
    setMessages([]);
    setActiveView('chat');
  };

  // Handler: Create Notebook from Sidebar
  const handleCreateNotebookFromSidebar = () => {
    const existing = loadNotebooks();
    const isEnglish = settings.language === 'English';
    const newNb: NotebookItem = {
      id: `nb-${Date.now()}`,
      title: isEnglish ? `Untitled Notebook ${existing.length + 1}` : `Notebook Baru ${existing.length + 1}`,
      description: isEnglish
        ? 'Personal knowledge & research notebook'
        : 'Catatan riset & sumber pengetahuan pribadi',
      sources: [],
      notes: '',
      aiSummary: '',
      updatedAt: new Date().toISOString(),
    };
    saveNotebooks([newNb, ...existing]);
    setSelectedNotebookId(newNb.id);
    setActiveView('notebooks');
  };

  // Handler: Delete Conversation (return to New Chat instead of jumping to the last opened chat)
  const handleDeleteConversation = async (convId: string) => {
    archivedOrDeletedConvIdsRef.current.add(convId);
    extraConversationsRef.current = extraConversationsRef.current.filter((c) => c.id !== convId);
    const remaining = conversations.filter((c) => c.id !== convId);
    if (activeConvIdRef.current === convId) {
      activeConvIdRef.current = null;
      setActiveConvId(null);
      setGuestMessages([]);
      setMessages([]);
      setActiveView('chat');
    }
    setConversations(remaining);
    if (user?.uid) {
      cacheConversationsLocally(user.uid, remaining);
    }
    removeCachedConversation(user?.uid || '', convId);

    try {
      if (user) {
        const fs = await getFirestoreService();
        await fs.deleteConversation(convId, user.uid);
        await fs.propagateSyncDeletion({ conversations: [convId] }).catch(() => {});
        syncWsNotifyRef.current?.(['conversations', 'messages']);
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    }
  };

  // Handler: Rename Conversation
  const handleRenameConversation = async (convId: string, newTitle: string) => {
    try {
      if (user) {
        const fs = await getFirestoreService();
        await fs.updateConversation(convId, { title: newTitle });
        triggerWebToAndroidSync(convId, ['conversations']);
      }
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, title: newTitle } : c))
      );
    } catch (err) {
      console.error('Failed to rename conversation:', err);
    }
  };

  // Handler: Pin / Unpin Conversation
  const handleTogglePinConversation = (convId: string) => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === convId);
      if (idx === -1) return prev;
      const target = prev[idx];
      // Move to top when pinned
      const rest = prev.filter((c) => c.id !== convId);
      return [{ ...target, title: target.title.startsWith('📌 ') ? target.title.replace('📌 ', '') : `📌 ${target.title}` }, ...rest];
    });
  };

  // Handler: Archive Full Conversation Snapshot to Library (survives Sidebar deletion/purge)
  const handleArchiveConversation = async (convId: string) => {
    const conv = conversations.find((c) => c.id === convId);
    const isEnglish = settings.language === 'English';

    try {
      let targetMessages: Message[] = [];
      if (convId === activeConvIdRef.current && messages.length > 0) {
        targetMessages = messages;
      } else if (user) {
        const fs = await getFirestoreService();
        targetMessages = await fs.getConversationMessages(convId);
      } else {
        targetMessages = guestMessages;
      }

      const archivedItem = await buildArchivedChatItem({
        userId: user?.uid || 'guest',
        conv: conv || {
          id: convId,
          title:
            targetMessages.find((m) => m.role === 'user')?.content?.slice(0, 60) ||
            (isEnglish ? 'Archived Chat' : 'Arsip Percakapan'),
          mode: activeMode,
          model: 'gemini-3.5-flash',
        },
        messages: targetMessages,
      });

      markLibraryItemPending(archivedItem.id);
      upsertLibraryItem(archivedItem);
      if (user) {
        const fs = await getFirestoreService();
        await fs.clearSyncTombstones({ library: [archivedItem.id] }).catch(() => {});
        await fs.archiveConversationAtomic(user.uid, archivedItem, convId).catch((err) => {
          console.warn('Cloud atomic archive warning:', err);
        });
      }

      archivedOrDeletedConvIdsRef.current.add(convId);
      extraConversationsRef.current = extraConversationsRef.current.filter((c) => c.id !== convId);
      const remaining = conversations.filter((c) => c.id !== convId);
      setConversations(remaining);
      if (user?.uid) {
        cacheConversationsLocally(user.uid, remaining);
      }
      removeCachedConversation(user?.uid || '', convId);
      if (activeConvIdRef.current === convId) {
        activeConvIdRef.current = null;
        setActiveConvId(null);
        setGuestMessages([]);
        setMessages([]);
      }
      if (user) {
        triggerWebToAndroidSync(convId, ['conversations', 'library']);
      }

      showGlobalToast(
        isEnglish
          ? `Archived "${archivedItem.title}" (${archivedItem.archivedMessages?.length || 0} messages) to Library.`
          : `"${archivedItem.title}" (${archivedItem.archivedMessages?.length || 0} pesan) diarsipkan ke Pustaka.`,
        isEnglish ? 'Open Library' : 'Buka Pustaka',
        () => setActiveView('library')
      );
    } catch (err) {
      console.error('Failed to archive conversation:', err);
      showGlobalToast(
        isEnglish
          ? 'Could not archive conversation. Please try again.'
          : 'Gagal mengarsipkan percakapan. Silakan coba lagi.'
      );
    }
  };

  // Handler: Move a single chat/studio image into Library and hide it from ImagesArea
  const handleMoveImageToLibrary = async (img: GalleryImageRecord) => {
    const libItem = await buildSavedImageItem({
      userId: user?.uid || 'guest',
      sourceId: img.id,
      title: img.prompt,
      imageUrl: img.imageUrl,
      model: img.model,
      sourceConvId: activeConvIdRef.current || undefined,
      sourceMessageId: img.sourceMessageId || img.id,
    });
    markChatImagesMoved([img.id]);
    markLibraryItemPending(libItem.id);
    upsertLibraryItem(libItem);
    if (user) {
      const fs = await getFirestoreService();
      await fs.clearSyncTombstones({ library: [libItem.id] }).catch(() => {});
      await fs.saveLibraryItemToCloud(user.uid, libItem).catch((err) => {
        console.warn('Cloud library image save warning:', err);
      });
      triggerWebToAndroidSync(undefined, ['library']);
    }
  };

  // Handler: Move all visible chat images into Library in one click (batched)
  const handleMoveAllImagesToLibrary = async (imgs: GalleryImageRecord[]) => {
    if (imgs.length === 0) return;
    markChatImagesMoved(imgs.map((i) => i.id));
    const fs = user ? await getFirestoreService() : null;
    const builtItems: LibraryItem[] = [];
    for (const img of imgs) {
      const libItem = await buildSavedImageItem({
        userId: user?.uid || 'guest',
        sourceId: img.id,
        title: img.prompt,
        imageUrl: img.imageUrl,
        model: img.model,
        sourceConvId: activeConvIdRef.current || undefined,
        sourceMessageId: img.sourceMessageId || img.id,
      });
      markLibraryItemPending(libItem.id);
      upsertLibraryItem(libItem);
      builtItems.push(libItem);
    }
    if (user && fs && builtItems.length > 0) {
      await fs.clearSyncTombstones({ library: builtItems.map((b) => b.id) }).catch(() => {});
      await fs.saveLibraryItemsBatch(user.uid, builtItems).catch(() => {});
      triggerWebToAndroidSync(undefined, ['library']);
    }
  };

  // Handler: Quick-save image directly from a chat bubble into Library
  const handleSaveImageFromChat = async (data: {
    id: string;
    imageUrl: string;
    title: string;
    model?: string;
    sourceMessageId?: string;
  }) => {
    const isEnglish = settings.language === 'English';
    const libItem = await buildSavedImageItem({
      userId: user?.uid || 'guest',
      sourceId: data.id,
      title: data.title,
      imageUrl: data.imageUrl,
      model: data.model,
      sourceConvId: activeConvIdRef.current || undefined,
      sourceMessageId: data.sourceMessageId || data.id,
    });
    markLibraryItemPending(libItem.id);
    upsertLibraryItem(libItem);
    if (user) {
      const fs = await getFirestoreService();
      await fs.clearSyncTombstones({ library: [libItem.id] }).catch(() => {});
      await fs.saveLibraryItemToCloud(user.uid, libItem).catch(() => {});
      triggerWebToAndroidSync(undefined, ['library']);
    }
    showGlobalToast(
      isEnglish ? 'Image saved to Maria Library' : 'Gambar disimpan ke Pustaka Maria',
      isEnglish ? 'Open Library' : 'Buka Pustaka',
      () => setActiveView('library')
    );
  };

  // Handler: Delete an item from Library
  const handleDeleteLibraryItem = async (itemId: string) => {
    markLibraryItemDeletedLocally(itemId);
    removeLibraryItemLocal(itemId);
    extraLibraryItemsRef.current = extraLibraryItemsRef.current.filter((it) => it.id !== itemId);
    if (user) {
      const fs = await getFirestoreService();
      await fs.deleteLibraryItemFromCloud(user.uid, itemId).catch((err) => {
        console.warn('Cloud library delete warning:', err);
      });
      await fs.propagateSyncDeletion({ library: [itemId] }).catch(() => {});
      syncWsNotifyRef.current?.(['library']);
    }
  };

  // Handler: Restore an archived chat snapshot back into active Chat Sidebar
  const handleRestoreArchivedChat = async (item: LibraryItem) => {
    const isEnglish = settings.language === 'English';
    try {
      if (user) {
        const fs = await getFirestoreService();
        const restoredId = await fs.restoreArchivedConversation(user.uid, item);
        activeConvIdRef.current = restoredId;
        setActiveConvId(restoredId);
        setActiveView('chat');
        syncWsNotifyRef.current?.(['conversations', 'messages']);
      } else {
        const restoredMsgs: Message[] = (item.archivedMessages || []).map((m, idx) => ({
          id: m.id || `restored_${Date.now()}_${idx}`,
          conversationId: 'guest_conv',
          userId: 'guest',
          role: m.role,
          content: m.content,
          model: m.model,
          mode: (m.mode as AiMode) || 'general',
          imageUri: m.imageUri,
          attachments: m.attachments?.map((a) => ({
            ...a,
            previewUrl: a.previewUrl || '',
            base64Data: '',
          })),
          groundingLinks: m.groundingLinks,
          createdAt: m.createdAtIso ? new Date(m.createdAtIso) : new Date(),
        }));
        activeConvIdRef.current = null;
        setActiveConvId(null);
        setGuestMessages(restoredMsgs);
        setMessages(restoredMsgs);
        setActiveView('chat');
      }
      showGlobalToast(
        isEnglish
          ? `Restored "${item.title}" back to chat.`
          : `Chat "${item.title}" berhasil dipulihkan.`
      );
    } catch (err) {
      console.error('Failed to restore archived chat:', err);
      showGlobalToast(
        isEnglish ? 'Failed to restore chat.' : 'Gagal memulihkan arsip chat.'
      );
    }
  };

  // Handler: Clear All Active History with 2FA verification (Library archives remain intact!)
  const handleConfirmPurgeAllHistory = async () => {
    const toDelete = [...conversations];
    for (const c of toDelete) archivedOrDeletedConvIdsRef.current.add(c.id);
    extraConversationsRef.current = [];
    convCursorRef.current = null;
    setHasMoreConversations(false);
    activeConvIdRef.current = null;
    setActiveConvId(null);
    setConversations([]);
    setMessages([]);
    setGuestMessages([]);
    setActiveView('chat');
    if (user?.uid) {
      cacheConversationsLocally(user.uid, []);
    }
    for (const conv of toDelete) {
      removeCachedConversation(user?.uid || '', conv.id);
    }

    try {
      if (user) {
        const fs = await getFirestoreService();
        await fs.deleteConversationsBatch(
          toDelete.map((c) => c.id),
          user.uid
        );
        await fs
          .propagateSyncDeletion({ conversations: toDelete.map((c) => c.id) })
          .catch(() => {});
        syncWsNotifyRef.current?.(['conversations', 'messages']);
      }
      showGlobalToast(
        settings.language === 'English'
          ? 'Active chat history cleared. Library archives remain intact.'
          : 'Riwayat chat aktif dihapus. Arsip & gambar di Pustaka tetap aman.'
      );
    } catch (err) {
      console.error('Error purging history:', err);
    }
  };

  // Handler: Edit Message (Fix typo / wrong text without duplicating turns)
  const handleEditMessage = async (messageId: string, newContent: string, resend: boolean) => {
    const currentList = messages;
    const targetIdx = currentList.findIndex((m) => m.id === messageId);
    if (targetIdx === -1) return;

    const targetMessage = currentList[targetIdx];
    const updatedTarget: Message = {
      ...targetMessage,
      content: newContent,
      editedAt: new Date(),
    };

    // If user only wanted to save in place without requesting a new AI reply
    if (!resend) {
      if (user && activeConvId) {
        const fs = await getFirestoreService();
        await fs.updateMessage(activeConvId, messageId, newContent);
        triggerWebToAndroidSync(activeConvId, ['messages']);
      }
      setGuestMessages((prev) =>
        prev.map((m) => (m.id === messageId ? updatedTarget : m))
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? updatedTarget : m))
      );
      return;
    }

    // RESEND REQUESTED:
    // Truncate previous subsequent turns following this user message to avoid duplicate messages & duplicate AI replies
    speechService.unlockAudio();
    setIsLoading(true);

    const prunedList = [
      ...currentList.slice(0, targetIdx),
      updatedTarget,
    ];
    const subsequentMessages = currentList.slice(targetIdx + 1);
    const subsequentIds = subsequentMessages.map((m) => m.id);
    const suppressExpiry = Date.now() + 30000;
    for (const delId of subsequentIds) {
      suppressedDeletedMsgIdsRef.current.set(delId, suppressExpiry);
      pendingCreatedMsgIdsRef.current.delete(delId);
    }

    // In state, replace message list up to this edited user turn
    setGuestMessages(prunedList);
    setMessages(prunedList);
    if (activeConvId) {
      cacheMessagesLocally(activeConvId, prunedList);
    }

    // If logged in with active conversation, atomically update edited message + delete subsequent messages in 1 batch
    if (user && activeConvId) {
      const fs = await getFirestoreService();
      await fs.editMessageAndPruneBatch(activeConvId, messageId, newContent, subsequentIds);
      if (subsequentIds.length > 0) {
        await fs
          .propagateSyncDeletion({
            messages: subsequentIds.map((id) => ({
              conversationId: activeConvId,
              messageId: id,
            })),
          })
          .catch(() => {});
      }
      syncWsNotifyRef.current?.(['messages']);
    }

    try {
      // Prepare conversation history up to the edited user message, preferring lightweight Gemini fileUris
      const editAdaptiveProfile = getAdaptiveProfile(networkSnapshot.mode);
      let remainingEditMediaBudget = Math.max(1024 * 1024, editAdaptiveProfile.maxHistoryMediaBytes || 3 * 1024 * 1024);
      const boundedPrunedList = prunedList.slice(-editAdaptiveProfile.maxHistoryTurns);
      const historyTurns = boundedPrunedList.map((m, idx) => {
        const isCurrentOrRecent = idx >= Math.max(0, boundedPrunedList.length - 3);
        return {
          role: m.role as 'user' | 'model',
          content: m.content,
          attachments: m.attachments?.map((a) => {
            const cachedAnalysis = getMediaAnalysis(a.id) || getMediaAnalysis(a.name);
            const analysisData = a.analysisData || cachedAnalysis?.data;
            const analysisMimeType = a.analysisMimeType || cachedAnalysis?.mimeType;
            const gifMeta = a.gifMeta || cachedAnalysis?.gifMeta;
            const cachedUri = a.fileUri || getMediaFileUri(a.id) || getMediaFileUri(a.name);
            const hasUsableUri = Boolean(
              cachedUri && (isGeminiFilesApiUri(cachedUri) || /^https?:\/\//i.test(cachedUri))
            );
            if (hasUsableUri && isCurrentOrRecent) {
              return {
                type: a.type,
                mimeType: a.mimeType,
                fileUri: cachedUri,
                data: '',
                name: a.name,
                size: a.size,
                ...(a.isGif ? { isGif: true } : {}),
                ...(gifMeta ? { gifMeta } : {}),
              };
            }
            const rawData = isCurrentOrRecent
              ? a.base64Data || getMediaBase64(a.id) || getMediaBase64(a.name) || ''
              : '';
            let safeData = '';
            if (rawData && rawData.length <= remainingEditMediaBudget) {
              safeData = rawData;
              remainingEditMediaBudget -= rawData.length;
            }
            return {
              type: a.type,
              mimeType: a.mimeType,
              data: safeData,
              name: a.name,
              size: a.size,
              ...(a.isGif ? { isGif: true } : {}),
              ...(isCurrentOrRecent && analysisData ? { analysisData, analysisMimeType } : {}),
              ...(gifMeta ? { gifMeta } : {}),
            };
          }),
        };
      });

      const isVoiceAuto = Boolean(settings.voiceEnabled || settings.voiceResponses);
      const personaObj = VOICE_PERSONAS.find((p) => p.id === (settings.voicePersona || 'wanita'));
      const activeVoiceName = personaObj?.geminiVoice || settings.geminiVoice || 'Aoede';

      // Check if edited message contains launch action (e.g. music or app open)
      const editLaunchAction = detectLaunchAction(newContent);
      if (editLaunchAction) {
        executeLaunch(editLaunchAction);
      }

      // Auto-trigger Image Generation on Edit if requested
      if (isImageIntent(newContent) || targetMessage.mode === 'image') {
        const effectivePrompt = targetMessage.mode === 'image' ? newContent : extractImagePrompt(newContent);
        const editImgPlaceholderId = `img_stream_${Date.now()}`;
        const editImgPlaceholder: Message = {
          id: editImgPlaceholderId,
          conversationId: activeConvId || 'guest_conv',
          userId: user ? user.uid : 'guest',
          role: 'model',
          content: '',
          model: 'Maria Vision 1.0',
          mode: 'image',
          isStreaming: true,
          createdAt: new Date(),
        };
        setMessages((prev) => [...prev, editImgPlaceholder]);
        if (!user || !activeConvId) {
          setGuestMessages((prev) => [...prev, editImgPlaceholder]);
        }

        const imgRes = await authFetch('/api/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: effectivePrompt,
            imageSize: '1K',
            aspectRatio: '1:1',
            engine: 'auto',
          }),
        });

        setMessages((prev) => prev.filter((m) => m.id !== editImgPlaceholderId));
        if (!user || !activeConvId) {
          setGuestMessages((prev) => prev.filter((m) => m.id !== editImgPlaceholderId));
        }

        if (imgRes.ok) {
          const imgData = await imgRes.json();
          let messageContent = `Berikut adalah ilustrasi AI yang dihasilkan untuk: "${newContent}"`;
          if (imgData.notice) {
            messageContent += `\n\n> ℹ️ ${imgData.notice}`;
          }

          const permImgAiId = user && activeConvId ? createClientDocId('msg') : `ai_${Date.now()}`;
          const imgAiIso = new Date().toISOString();
          const modelMessageObj: Message = {
            id: permImgAiId,
            conversationId: activeConvId || 'guest_conv',
            userId: user ? user.uid : 'guest',
            role: 'model',
            content: messageContent,
            model: imgData.model || 'Maria Vision 1.0',
            mode: 'image',
            imageUri: imgData.imageUrl,
            createdAt: new Date(imgAiIso),
            createdAtIso: imgAiIso,
          };

          if (user && activeConvId) {
            pendingCreatedMsgIdsRef.current.set(permImgAiId, Date.now() + 20000);
            const fs = await getFirestoreService();
            const savedId = await fs.addMessage(activeConvId, user.uid, {
              id: permImgAiId,
              createdAtIso: imgAiIso,
              role: 'model',
              content: modelMessageObj.content,
              model: modelMessageObj.model,
              imageUri: modelMessageObj.imageUri,
            }).catch(() => '');
            if (savedId) {
              appendSavedCloudMessage(savedId, modelMessageObj);
              triggerWebToAndroidSync(activeConvId, ['messages']);
            } else {
              setMessages((prev) => [...prev, modelMessageObj]);
            }
          } else {
            setGuestMessages((prev) => [...prev, modelMessageObj]);
            setMessages((prev) => [...prev, modelMessageObj]);
          }
          setIsLoading(false);
          return;
        }
        let errMessage = 'Gagal menghasilkan gambar AI.';
        try {
          const errData = await imgRes.json();
          if (errData?.error) errMessage = errData.error;
        } catch {}
        throw new Error(errMessage);
      }

      const editDeviceTime = buildClientDeviceTime();
      const editUserName = resolveUserAccountName(user, settings);
      const editUserMemories =
        settings.memoryEnabled !== false
          ? userMemoryService.getFormattedMemoryPrompt(editUserName, {
              userBio: settings.userBio,
              responsePreferences: settings.responsePreferences,
              memorySummary: settings.memorySummary,
            })
          : '';
      const { buildActiveConnectorsPayload } = await getPluginsCatalog();

      // Resilient fetch with automatic retry for transient network reconnections
      let response: Response | null = null;
      let lastFetchError: any = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await authFetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: historyTurns,
              mode: targetMessage.mode || activeMode,
              systemInstruction: buildSettingsSystemAddendum(settings),
              webSearch: (settings.webSearchDefault ?? true) && (settings.enabledPlugins?.includes('google-search') ?? true),
              allowEmojis: shouldAllowEmojis(settings),
              location: undefined,
              withVoice: isVoiceAuto,
              voiceName: activeVoiceName,
              personaId: settings.voicePersona || 'wanita',
              deviceTime: editDeviceTime,
              userMemories: editUserMemories,
              userName: editUserName,
              activeConnectors: buildActiveConnectorsPayload(settings.enabledPlugins || []),
              planTier: resolvedPlanTier,
              thinkingEffort: readSavedThinkingEffort(),
            }),
          });
          if (response.ok) break;
        } catch (fetchErr: any) {
          lastFetchError = fetchErr;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 600)); // Brief backoff for reconnection
          }
        }
      }

      if (!response || !response.ok) {
        let errMessage = 'Gagal mengambil jawaban AI.';
        try {
          if (response) {
            const ct = response.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
              const errData = await response.json();
              if (errData.error) errMessage = errData.error;
            } else if (response.status === 429) {
              errMessage = 'Batas frekuensi permintaan tercapai (Rate limit). Tunggu 1 menit lalu coba kembali.';
            } else if (response.status === 403) {
              errMessage = 'Permintaan tidak dapat diproses (HTTP 403).';
            } else if (response.status === 503) {
              errMessage = 'Layanan AI sedang sibuk (503).';
            } else if (response.status >= 500) {
              errMessage = 'Server AI sedang mengalami gangguan sementara (500).';
            } else {
              errMessage = `Koneksi ke server AI terganggu (HTTP ${response.status}).`;
            }
          } else if (lastFetchError?.message) {
            errMessage = `Koneksi terputus: ${lastFetchError.message}`;
          }
        } catch {}

        const cleanErrMessage = errMessage.replace(/\.+$/, '');
        const permErrId = user && activeConvId ? createClientDocId('msg') : `ai_${Date.now()}`;
        const errIso = new Date().toISOString();
        const errorNotice: Message = {
          id: permErrId,
          conversationId: activeConvId || 'guest_conv',
          userId: user ? user.uid : 'guest',
          role: 'model',
          content: `Mohon maaf, terjadi kendala saat memproses pesan: ${cleanErrMessage}. Silakan coba kirim ulang.`,
          model: 'system',
          createdAt: new Date(errIso),
          createdAtIso: errIso,
        };

        if (user && activeConvId) {
          pendingCreatedMsgIdsRef.current.set(permErrId, Date.now() + 20000);
          const fs = await getFirestoreService();
          const savedId = await fs.addMessage(activeConvId, user.uid, {
            id: permErrId,
            createdAtIso: errIso,
            role: 'model',
            content: errorNotice.content,
            model: errorNotice.model,
          }).catch(() => '');
          if (savedId) {
            appendSavedCloudMessage(savedId, errorNotice);
            triggerWebToAndroidSync(activeConvId, ['messages']);
          } else {
            setMessages((prev) => [...prev, errorNotice]);
          }
        } else {
          setGuestMessages((prev) => [...prev, errorNotice]);
          setMessages((prev) => [...prev, errorNotice]);
        }
        return;
      }

      const ct = response.headers.get('content-type') || '';
      let data: any = {};
      if (ct.includes('application/json')) {
        data = await response.json();
      } else {
        throw new Error('Layanan sedang menyinkronkan data. Silakan coba sesaat lagi.');
      }

      const citedEditContent = injectGroundingCitations(
        data.text || 'Tidak ada teks yang dihasilkan.',
        data.groundingLinks,
        data.groundingSupports
      );
      const permEditAiId = user && activeConvId ? createClientDocId('msg') : `ai_${Date.now()}`;
      const editAiIso = new Date().toISOString();
      const modelMessageObj: Message = {
        id: permEditAiId,
        conversationId: activeConvId || 'guest_conv',
        userId: user ? user.uid : 'guest',
        role: 'model',
        content: citedEditContent,
        model: data.model,
        mode: targetMessage.mode || activeMode,
        groundingLinks: data.groundingLinks,
        audioUri: data.audioUrl,
        launchAction: editLaunchAction || undefined,
        createdAt: new Date(editAiIso),
        createdAtIso: editAiIso,
      };

      if (user && activeConvId) {
        pendingCreatedMsgIdsRef.current.set(permEditAiId, Date.now() + 20000);
        const fs = await getFirestoreService();
        const savedId = await fs.addMessage(activeConvId, user.uid, {
          id: permEditAiId,
          createdAtIso: editAiIso,
          role: 'model',
          content: modelMessageObj.content,
          model: modelMessageObj.model,
          groundingLinks: modelMessageObj.groundingLinks,
          audioUri: modelMessageObj.audioUri,
          launchAction: modelMessageObj.launchAction ? { ...modelMessageObj.launchAction } : undefined,
        }).catch(() => '');
        if (savedId) {
          appendSavedCloudMessage(savedId, modelMessageObj);
          triggerWebToAndroidSync(activeConvId, ['messages']);
        } else {
          setMessages((prev) => [...prev, modelMessageObj]);
        }
      } else {
        setGuestMessages((prev) => [...prev, modelMessageObj]);
        setMessages((prev) => [...prev, modelMessageObj]);
      }

      // Auto TTS voice readout if enabled
      if (isVoiceAuto && modelMessageObj.content) {
        if (data.audioUrl) {
          speechService.playAudioDirectly(data.audioUrl, {
            messageId: modelMessageObj.id,
            speed: settings.speechSpeed || '1x',
            personaId: settings.voicePersona || 'wanita',
          });
        } else {
          speechService.speak(modelMessageObj.content, {
            messageId: modelMessageObj.id,
            speed: settings.speechSpeed || '1x',
            voiceName: activeVoiceName,
            personaId: settings.voicePersona || 'wanita',
            ttsModel: settings.ttsModel || 'gemini-3.8-flash-lite-tts',
          });
        }
      }
    } catch (err: any) {
      console.warn('Notice during message edit exchange:', err?.message || err);
    } finally {
      setIsLoading(false);
    }
  };

  // Handler: Regenerate AI Response from the preceding user prompt
  const handleRegenerateMessage = async (modelMessageId: string) => {
    if (isLoading) return;
    const currentList = messages;
    const modelIdx = currentList.findIndex((m) => m.id === modelMessageId);
    if (modelIdx === -1) return;

    let targetUserMsg: Message | null = null;
    for (let i = modelIdx - 1; i >= 0; i--) {
      if (currentList[i].role === 'user') {
        targetUserMsg = currentList[i];
        break;
      }
    }
    if (!targetUserMsg) return;
    await handleEditMessage(targetUserMsg.id, targetUserMsg.content, true);
  };

  // Image Studio Modal Handlers
  const handleOpenImageStudio = (baseImage?: string, prompt?: string) => {
    setStudioBaseImage(baseImage || null);
    setStudioPrompt(prompt || '');
    setIsImageStudioOpen(true);
  };

  const handleSendStudioImageToChat = async (
    imageUrl: string,
    promptText: string,
    modelName: string
  ) => {
    let currentConvId = activeConvIdRef.current;
    const fs = user ? await getFirestoreService() : null;
    const studioIso = new Date().toISOString();
    const contentText = `Berikut adalah hasil kreasi Studio Gambar AI untuk: "${promptText}"`;

    if (user && fs && !currentConvId) {
      const studioMsgId = createClientDocId('msg');
      pendingCreatedMsgIdsRef.current.set(studioMsgId, Date.now() + 20000);
      const { convId, messageId } = await fs
        .createConversationWithMessage(
          user.uid,
          promptText.slice(0, 32) || 'Studio Gambar AI',
          'image',
          modelName || 'gemini-3.1-flash-lite-image',
          {
            id: studioMsgId,
            createdAtIso: studioIso,
            role: 'model',
            content: contentText,
            model: modelName,
            imageUri: imageUrl,
          }
        )
        .catch(() => ({ convId: '', messageId: '' }));
      if (convId) {
        activeConvIdRef.current = convId;
        setActiveConvId(convId);
        const modelMessageObj: Message = {
          id: messageId || studioMsgId,
          conversationId: convId,
          userId: user.uid,
          role: 'model',
          content: contentText,
          model: modelName,
          mode: 'image',
          imageUri: imageUrl,
          createdAt: new Date(studioIso),
          createdAtIso: studioIso,
        };
        appendSavedCloudMessage(messageId || studioMsgId, modelMessageObj);
        triggerWebToAndroidSync(convId, ['conversations', 'messages']);
        return;
      }
    }

    const studioMsgId = user && currentConvId ? createClientDocId('msg') : `ai_${Date.now()}`;
    const modelMessageObj: Message = {
      id: studioMsgId,
      conversationId: currentConvId || 'guest_conv',
      userId: user ? user.uid : 'guest',
      role: 'model',
      content: contentText,
      model: modelName,
      mode: 'image',
      imageUri: imageUrl,
      createdAt: new Date(studioIso),
      createdAtIso: studioIso,
    };

    if (user && fs && currentConvId) {
      pendingCreatedMsgIdsRef.current.set(studioMsgId, Date.now() + 20000);
      const savedId = await fs.addMessage(currentConvId, user.uid, {
        id: studioMsgId,
        createdAtIso: studioIso,
        role: 'model',
        content: modelMessageObj.content,
        model: modelMessageObj.model,
        imageUri: modelMessageObj.imageUri,
      }).catch(() => '');
      if (savedId) {
        appendSavedCloudMessage(savedId, modelMessageObj);
        triggerWebToAndroidSync(currentConvId, ['conversations', 'messages']);
      } else {
        setMessages((prev) => [...prev, modelMessageObj]);
      }
    } else {
      setGuestMessages((prev) => [...prev, modelMessageObj]);
      setMessages((prev) => [...prev, modelMessageObj]);
    }
  };

  // Handler: Send Message
  const handleSendMessage = async (
    content: string,
    mode: AiMode = activeMode,
    imageConfig?: { imageSize: '1K' | '2K' | '4K'; aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4' },
    attachments?: MediaAttachment[],
    webSearchEnabled: boolean = true,
    replayOptions?: {
      skipUserAppend?: boolean;
      replayQueueId?: string;
      localMessageIdToUpdate?: string;
      targetConvId?: string | null;
    }
  ) => {
    if ((!content.trim() && (!attachments || attachments.length === 0)) || isLoading) return;

    const safeContent = content;

    // Pre-unlock audio context within user gesture
    speechService.unlockAudio();

    const isEphemeral = Boolean(settings.temporaryChat) || settings.saveChatHistory === false;
    let resolvedConvId: string | null =
      replayOptions?.targetConvId !== undefined
        ? replayOptions.targetConvId
        : isEphemeral
        ? null
        : activeConvIdRef.current;

    const isCurrentlyOffline =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      networkSnapshot.mode === 'offline';

    // Offline Guard: Queue text messages locally instead of failing, and auto-send upon reconnect
    if (isCurrentlyOffline && !replayOptions?.skipUserAppend) {
      if (attachments && attachments.length > 0) {
        showGlobalToast(
          settings.language === 'English'
            ? 'Connection is offline. Media attachments require an internet connection.'
            : 'Koneksi sedang terputus. Pengiriman lampiran media membutuhkan koneksi internet.'
        );
        return;
      }

      const offlineMsgId = `usr_${Date.now()}`;
      const offlineMsg: Message = {
        id: offlineMsgId,
        conversationId: resolvedConvId || 'guest_conv',
        userId: user ? user.uid : 'guest',
        role: 'user',
        content: safeContent,
        mode,
        isQueuedOffline: true,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, offlineMsg]);
      if (!user || isEphemeral) {
        setGuestMessages((prev) => [...prev, offlineMsg]);
      }

      const queueItem: OfflineOutboxItem = {
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: user ? user.uid : 'guest',
        conversationId: resolvedConvId,
        localMessageId: offlineMsgId,
        content: safeContent,
        mode,
        webSearchEnabled,
        createdAtMs: Date.now(),
      };
      setOutboxItems(enqueueOfflineOutboxItem(queueItem));
      showGlobalToast(
        settings.language === 'English'
          ? 'You are offline. Message saved and will send automatically when back online.'
          : 'Koneksi terputus. Pesan disimpan lokal dan akan terkirim otomatis saat online.'
      );
      return;
    }

    // Detect Windows Open action (Music, Discord, YouTube, external sites)
    const launchAction = detectLaunchAction(safeContent);
    if (launchAction) {
      setActiveConnectingAction(launchAction);
      executeLaunch(launchAction);
    }

    setIsLoading(true);
    setAiRequestPhase('waiting');
    setActiveView('chat');

    const userCreatedAtIso = new Date().toISOString();
    const userMsgId =
      replayOptions?.localMessageIdToUpdate ||
      (user && !isEphemeral ? createClientDocId('msg') : `usr_${Date.now()}`);
    if (user && !isEphemeral) {
      pendingCreatedMsgIdsRef.current.set(userMsgId, Date.now() + 25000);
    }
    const userMessageObj: Message = {
      id: userMsgId,
      conversationId: resolvedConvId || 'guest_conv',
      userId: user ? user.uid : 'guest',
      role: 'user',
      content: safeContent,
      mode,
      attachments,
      isQueuedOffline: false,
      createdAt: new Date(userCreatedAtIso),
      createdAtIso: userCreatedAtIso,
    };

    if (replayOptions?.skipUserAppend) {
      if (replayOptions.localMessageIdToUpdate) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === replayOptions.localMessageIdToUpdate ? { ...m, isQueuedOffline: false } : m
          )
        );
      }
    } else {
      // Show user message immediately in the UI (zero perceived latency)
      setMessages((prev) => [...prev, userMessageObj]);
      if (!user || isEphemeral) {
        setGuestMessages((prev) => [...prev, userMessageObj]);
      }
    }

    const streamAiId = user && !isEphemeral ? createClientDocId('msg') : `ai_${Date.now()}`;
    try {
      let currentConvId = resolvedConvId;
      const isImageRequest = mode === 'image' || isImageIntent(safeContent);

      // Run Firestore conversation creation & user message persistence atomically so it never blocks AI response latency
      const userPersistPromise: Promise<string | null> = (async () => {
        if (!user || isEphemeral) return currentConvId;
        const fs = await getFirestoreService();
        const sanitizedAttachments = attachments?.map((a) => ({
          id: a.id,
          name: a.name,
          size: a.size,
          mimeType: a.mimeType,
          type: a.type,
          previewUrl: a.previewUrl,
          ...(a.originalUrl && /^https?:\/\//i.test(a.originalUrl) ? { originalUrl: a.originalUrl } : {}),
          ...(typeof a.duration === 'number' ? { duration: a.duration } : {}),
          ...(Array.isArray(a.waveform) ? { waveform: a.waveform } : {}),
          ...(a.fileUri ? { fileUri: a.fileUri } : {}),
          ...(a.isGif ? { isGif: true } : {}),
          ...(a.gifMeta ? { gifMeta: a.gifMeta } : {}),
        }));
        let convId = currentConvId;
        if (!convId) {
          const firstAtt = attachments?.[0];
          const voiceTitle =
            firstAtt?.type === 'audio'
              ? `Pesan Suara (${
                  typeof firstAtt.duration === 'number'
                    ? `${Math.floor(firstAtt.duration / 60)}:${Math.floor(firstAtt.duration % 60)
                        .toString()
                        .padStart(2, '0')}`
                    : '0:01'
                })`
              : firstAtt?.name;
          const trimmed = safeContent.trim();
          const titleSnippet =
            trimmed.length > 35
              ? trimmed.slice(0, 35) + '...'
              : trimmed || voiceTitle || 'Percakapan Baru';
          const created = await fs
            .createConversationWithMessage(
              user.uid,
              titleSnippet,
              mode,
              'gemini-3.5-flash',
              {
                id: userMsgId,
                createdAtIso: userCreatedAtIso,
                role: 'user',
                content,
                attachments: sanitizedAttachments,
              }
            )
            .catch((persistErr) => {
              console.warn('Conversation + initial message batch warning:', persistErr);
              return { convId: '', messageId: '' };
            });
          if (created.convId) {
            convId = created.convId;
            currentConvId = convId;
            resolvedConvId = convId;
            activeConvIdRef.current = convId;
            setActiveConvId(convId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === userMsgId || m.id === streamAiId ? { ...m, conversationId: convId! } : m
              )
            );
            if (created.messageId) {
              reconcileLocalMessageId(userMsgId, created.messageId);
            }
            syncWsNotifyRef.current?.(['conversations', 'messages']);
          }
          return convId;
        }

        if (convId) {
          const savedUserMsgId = await fs.addMessage(convId, user.uid, {
            id: userMsgId,
            createdAtIso: userCreatedAtIso,
            role: 'user',
            content,
            attachments: sanitizedAttachments,
          }).catch((persistErr) => {
            console.warn('User message Firestore sync warning:', persistErr);
            return '';
          });
          if (savedUserMsgId) {
            reconcileLocalMessageId(userMsgId, savedUserMsgId);
            syncWsNotifyRef.current?.(['conversations', 'messages']);
          }
        }
        return convId;
      })();

      // Handle Image Generation & Editing Mode (Explicit Mode OR Auto-Detected Intent from prompt)
      if (isImageRequest) {
        const imgAttachment = attachments?.find((a) => a.type === 'image');
        const baseImage = imgAttachment?.base64Data || imgAttachment?.originalUrl || imgAttachment?.previewUrl;
        const mimeType = imgAttachment?.mimeType;

        const effectivePrompt = mode === 'image' ? content : extractImagePrompt(content);

        // Immediately show ChatGPT-style DotLoader card in the AI message slot at t=0ms
        const imgPlaceholderId = `img_stream_${Date.now()}`;
        const imgPlaceholder: Message = {
          id: imgPlaceholderId,
          conversationId: currentConvId || 'guest_conv',
          userId: user ? user.uid : 'guest',
          role: 'model',
          content: '',
          model: 'Maria Vision 1.0',
          mode: 'image',
          isStreaming: true,
          createdAt: new Date(),
        };
        setMessages((prev) => [...prev, imgPlaceholder]);
        if (!user || isEphemeral) {
          setGuestMessages((prev) => [...prev, imgPlaceholder]);
        }

        const imgRes = await authFetch('/api/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: effectivePrompt,
            imageSize: imageConfig?.imageSize || '1K',
            aspectRatio: imageConfig?.aspectRatio || '1:1',
            baseImage,
            mimeType,
            engine: 'auto',
          }),
        });

        setMessages((prev) => prev.filter((m) => m.id !== imgPlaceholderId));
        if (!user || isEphemeral) {
          setGuestMessages((prev) => prev.filter((m) => m.id !== imgPlaceholderId));
        }

        if (!imgRes.ok) {
          let errMessage = 'Gagal menghasilkan gambar AI.';
          try {
            const errData = await imgRes.json();
            if (errData.error) errMessage = errData.error;
          } catch {}
          throw new Error(errMessage);
        }

        const imgData = await imgRes.json();

        let messageContent = baseImage
          ? `Berikut adalah hasil modifikasi / edit gambar untuk: "${content}"`
          : `Berikut adalah ilustrasi AI yang dihasilkan untuk: "${content}"`;
        if (imgData.notice) {
          messageContent += `\n\n> ℹ️ ${imgData.notice}`;
        }

        const persistedConvId = await userPersistPromise;
        const imgAiId = user && persistedConvId && !isEphemeral ? createClientDocId('msg') : `ai_${Date.now()}`;
        const imgAiIso = new Date().toISOString();
        const modelMessageObj: Message = {
          id: imgAiId,
          conversationId: persistedConvId || currentConvId || 'guest_conv',
          userId: user ? user.uid : 'guest',
          role: 'model',
          content: messageContent,
          model: imgData.model || 'Maria Vision 1.0',
          mode: 'image',
          imageUri: imgData.imageUrl,
          createdAt: new Date(imgAiIso),
          createdAtIso: imgAiIso,
        };

        if (user && persistedConvId && !isEphemeral) {
          pendingCreatedMsgIdsRef.current.set(imgAiId, Date.now() + 20000);
          const fs = await getFirestoreService();
          const savedId = await fs.addMessage(persistedConvId, user.uid, {
            id: imgAiId,
            createdAtIso: imgAiIso,
            role: 'model',
            content: modelMessageObj.content,
            model: modelMessageObj.model,
            imageUri: modelMessageObj.imageUri,
          }).catch(() => '');
          if (savedId) {
            appendSavedCloudMessage(savedId, modelMessageObj);
            triggerWebToAndroidSync(persistedConvId, ['conversations', 'messages']);
          } else {
            setMessages((prev) => [...prev, modelMessageObj]);
          }
        } else {
          setGuestMessages((prev) => [...prev, modelMessageObj]);
          setMessages((prev) => [...prev, modelMessageObj]);
        }

        // Auto TTS voice readout if enabled
        const isVoiceAuto = Boolean(settings.voiceEnabled || settings.voiceResponses);
        if (isVoiceAuto) {
          speechService.speak(modelMessageObj.content, {
            messageId: modelMessageObj.id,
            speed: settings.speechSpeed || '1x',
            voiceName: settings.geminiVoice || 'Kore',
            ttsModel: settings.ttsModel || 'gemini-3.8-flash-lite-tts',
          });
        }

        setIsLoading(false);
        return;
      }

      // Show orbital responding animation immediately at t=0ms in Maria's message slot
      let streamModel = webSearchEnabled && (settings.enabledPlugins?.includes('google-search') ?? true)
        ? 'gemini-4-hydrogen'
        : 'gemini-3.1-flash-lite';
      const initialAiMsg: Message = {
        id: streamAiId,
        conversationId: currentConvId || 'guest_conv',
        userId: user ? user.uid : 'guest',
        role: 'model',
        content: '',
        model: streamModel,
        mode,
        launchAction: launchAction || undefined,
        isStreaming: true,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, initialAiMsg]);
      if (!user || !currentConvId) {
        setGuestMessages((prev) => [...prev, initialAiMsg]);
      }

      // Handle Standard, Thinking, Fast, Search, Maps, Science Chat
      let userLocation: { latitude: number; longitude: number } | undefined;
      if (mode === 'maps' && navigator.geolocation) {
        try {
          userLocation = await new Promise((resolve) => {
            navigator.geolocation.getCurrentPosition(
              (pos) =>
                resolve({
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                }),
              () => resolve(undefined),
              { timeout: 3000 }
            );
          });
        } catch {}
      }

      // Ensure any large video/media attachment in the current turn uses Gemini Files API fileUri
      const resolvedCurrentAttachments = attachments
        ? await Promise.all(
            attachments.map(async (a) => {
              const rawUri = a.fileUri || getMediaFileUri(a.id);
              let uri = isGeminiFilesApiUri(rawUri) ? rawUri : undefined;
              let data = uri ? '' : a.base64Data || getMediaBase64(a.id) || '';

              const needsFilesApi =
                !uri && (a.type === 'video' || (a.size || 0) > 6 * 1024 * 1024 || data.length > 8 * 1024 * 1024);

              if (needsFilesApi) {
                const blob = await resolveOriginalBlob(a.id);
                if (blob) {
                  const uploaded = await uploadMediaToGemini(blob, a.name, a.mimeType || 'video/mp4');
                  uri = uploaded.fileUri;
                  storeMediaFileUri(a.id, uri);
                  data = '';
                } else if (!data && rawUri && /^https?:\/\//i.test(rawUri)) {
                  uri = rawUri;
                } else if (data.length > 10 * 1024 * 1024) {
                  throw new Error(
                    `Ukuran berkas "${a.name}" (${(a.size / (1024 * 1024)).toFixed(1)} MB) terlalu besar untuk dikirim tanpa unggahan chunk.`
                  );
                }
              }

              const cachedAnalysis = getMediaAnalysis(a.id) || getMediaAnalysis(a.name);
              const analysisData = a.analysisData || cachedAnalysis?.data;
              const analysisMimeType = a.analysisMimeType || cachedAnalysis?.mimeType;
              const gifMeta = a.gifMeta || cachedAnalysis?.gifMeta;

              return {
                type: a.type,
                mimeType: a.mimeType,
                ...(uri ? { fileUri: uri } : {}),
                data,
                name: a.name,
                size: a.size,
                ...(a.isGif ? { isGif: true } : {}),
                ...(analysisData ? { analysisData, analysisMimeType } : {}),
                ...(gifMeta ? { gifMeta } : {}),
              };
            })
          )
        : undefined;

      const adaptiveProfile = getAdaptiveProfile(networkSnapshot.mode);
      const effectiveServerNetworkMode =
        networkSnapshot.mode === 'offline' ? 'slow' : networkSnapshot.mode;

      // Prepare conversation history excluding the current message, bounded by current network quality
      const filteredHistory = messages
        .filter(
          (m) =>
            m.id !== userMessageObj.id &&
            (m.content.trim().length > 0 || (m.attachments && m.attachments.length > 0))
        )
        .slice(-adaptiveProfile.maxHistoryTurns);
      let remainingHistoryMediaBudget = adaptiveProfile.maxHistoryMediaBytes;
      const priorTurns = filteredHistory.map((m, idx) => {
        const isVeryRecent =
          adaptiveProfile.maxMediaHistoryTurns > 0 &&
          idx >= Math.max(0, filteredHistory.length - adaptiveProfile.maxMediaHistoryTurns);
        return {
          role: m.role as 'user' | 'model',
          content: m.content,
          attachments: m.attachments?.map((a) => {
            const cachedAnalysis = getMediaAnalysis(a.id) || getMediaAnalysis(a.name);
            const analysisData = a.analysisData || cachedAnalysis?.data;
            const analysisMimeType = a.analysisMimeType || cachedAnalysis?.mimeType;
            const gifMeta = a.gifMeta || cachedAnalysis?.gifMeta;
            const cachedUri = a.fileUri || getMediaFileUri(a.id);
            const hasUsableUri = Boolean(
              cachedUri && (isGeminiFilesApiUri(cachedUri) || /^https?:\/\//i.test(cachedUri))
            );
            if (hasUsableUri && isVeryRecent) {
              return {
                type: a.type,
                mimeType: a.mimeType,
                fileUri: cachedUri,
                data: '',
                name: a.name,
                size: a.size,
                ...(a.isGif ? { isGif: true } : {}),
                ...(gifMeta ? { gifMeta } : {}),
              };
            }
            const rawData =
              isVeryRecent && remainingHistoryMediaBudget > 0
                ? a.base64Data || getMediaBase64(a.id) || ''
                : '';
            let safeData = '';
            if (rawData && rawData.length <= remainingHistoryMediaBudget) {
              safeData = rawData;
              remainingHistoryMediaBudget -= rawData.length;
            }
            return {
              type: a.type,
              mimeType: a.mimeType,
              data: safeData,
              name: a.name,
              size: a.size,
              ...(a.isGif ? { isGif: true } : {}),
              ...(isVeryRecent && analysisData ? { analysisData, analysisMimeType } : {}),
              ...(gifMeta ? { gifMeta } : {}),
            };
          }),
        };
      });

      // Append current turn
      const historyTurns = [
        ...priorTurns,
        {
          role: 'user' as const,
          content,
          attachments: resolvedCurrentAttachments,
        },
      ];

      const isVoiceAuto = Boolean(settings.voiceEnabled || settings.voiceResponses);
      const personaObj = VOICE_PERSONAS.find((p) => p.id === (settings.voicePersona || 'wanita'));
      const activeVoiceName = personaObj?.geminiVoice || settings.geminiVoice || 'Aoede';

      // Read device real-time clock, UTC offset, and timezone for accurate temporal responses
      const deviceTime = buildClientDeviceTime();

      // Auto-extract personal facts and preferences to Maria's permanent memory (only if memoryEnabled & autoMemoryExtraction & not temporaryChat)
      const isEphemeralSession = Boolean(settings.temporaryChat) || settings.saveChatHistory === false;
      if (
        settings.memoryEnabled !== false &&
        settings.autoMemoryExtraction !== false &&
        !isEphemeralSession
      ) {
        userMemoryService.extractFromUserText(content);
      }
      const activeUserName = resolveUserAccountName(user, settings);
      const userMemories =
        settings.memoryEnabled !== false
          ? userMemoryService.getFormattedMemoryPrompt(activeUserName, {
              userBio: settings.userBio,
              responsePreferences: settings.responsePreferences,
              memorySummary: settings.memorySummary,
            })
          : '';
      const effectiveWebSearch =
        webSearchEnabled &&
        (settings.enabledPlugins?.includes('google-search') ?? true) &&
        (mode === 'search' || adaptiveProfile.allowAutoExtraSearch || queryNeedsLiveSearch(safeContent));
      const customSystemInstruction = buildSettingsSystemAddendum(settings);

      // Stream SSE response for instant real-time tokens (Zero waiting time!)
      let streamedSuccess = false;
      let fullText = '';
      let streamGroundingLinks: any[] = [];

      const allowEmojis = shouldAllowEmojis(settings);
      const { buildActiveConnectorsPayload } = await getPluginsCatalog();
      const activeConnectors = buildActiveConnectorsPayload(settings.enabledPlugins || []);

      let definitiveStreamError: string | null = null;
      const streamAttemptStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        const streamRes = await authFetch('/api/chat-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: historyTurns,
            mode,
            systemInstruction: customSystemInstruction,
            location: userLocation,
            webSearch: effectiveWebSearch,
            allowEmojis,
            deviceTime,
            userMemories,
            userName: activeUserName,
            activeConnectors,
            autonomousMode: Boolean(settings.autonomousMode),
            networkMode: effectiveServerNetworkMode,
            planTier: resolvedPlanTier,
            thinkingEffort: readSavedThinkingEffort(),
          }),
        });

        const headerLatency = Math.max(
          1,
          Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - streamAttemptStartedAt)
        );
        const currentBrowserConn = readBrowserConnection();
        setNetworkSnapshot({
          mode: computeNetworkMode(true, headerLatency, currentBrowserConn),
          online: true,
          latencyMs: headerLatency,
          browserInfo: currentBrowserConn,
          lastCheckedAt: Date.now(),
        });

        const contentType = streamRes.headers.get('content-type') || '';
        if (!streamRes.ok && (streamRes.status === 400 || streamRes.status === 403 || streamRes.status === 429)) {
          if (contentType.includes('application/json')) {
            const errJson = await streamRes.json().catch(() => ({}));
            if (errJson?.error) definitiveStreamError = errJson.error;
          }
          if (!definitiveStreamError) {
            definitiveStreamError =
              streamRes.status === 429
                ? 'Terlalu banyak permintaan. Tunggu 1 menit lalu coba kembali.'
                : `Permintaan tidak dapat diproses (HTTP ${streamRes.status}).`;
          }
          setMessages((prev) => prev.filter((m) => m.id !== streamAiId));
          setGuestMessages((prev) => prev.filter((m) => m.id !== streamAiId));
        } else if (streamRes.ok && streamRes.body && contentType.includes('text/event-stream')) {
          const reader = streamRes.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          setIsLoading(false); // Release input lock cleanly as SSE stream opens
          setAiRequestPhase('streaming');

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data: ')) continue;
              const dataStr = trimmed.slice(6);
              if (dataStr === '[DONE]') continue;

              try {
                const parsed = JSON.parse(dataStr);
                if (parsed.type === 'chunk' && parsed.text) {
                  fullText += parsed.text;
                  if (parsed.model) streamModel = parsed.model;

                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === streamAiId
                        ? { ...m, content: fullText, model: streamModel, isStreaming: true }
                        : m
                    )
                  );
                } else if (parsed.type === 'done') {
                  if (parsed.model) streamModel = parsed.model;
                  if (parsed.groundingLinks) streamGroundingLinks = parsed.groundingLinks;
                  if (parsed.groundingSupports && streamGroundingLinks.length > 0) {
                    fullText = injectGroundingCitations(
                      fullText,
                      streamGroundingLinks,
                      parsed.groundingSupports
                    );
                  }
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === streamAiId
                        ? {
                            ...m,
                            content: fullText,
                            model: streamModel,
                            groundingLinks: streamGroundingLinks,
                            isStreaming: false,
                          }
                        : m
                    )
                  );
                }
              } catch {}
            }
          }

          // Process any residual trailing line in buffer
          if (buffer.trim().startsWith('data: ')) {
            const dataStr = buffer.trim().slice(6);
            if (dataStr !== '[DONE]') {
              try {
                const parsed = JSON.parse(dataStr);
                if (parsed.type === 'chunk' && parsed.text) {
                  fullText += parsed.text;
                }
              } catch {}
            }
          }

          // Mark streaming completed
          setMessages((prev) =>
            prev.map((m) => (m.id === streamAiId ? { ...m, isStreaming: false } : m))
          );

          if (fullText.trim()) {
            const finalLaunchAction = launchAction || detectLaunchAction(fullText);
            if (finalLaunchAction && !launchAction) {
              setActiveConnectingAction(finalLaunchAction);
              executeLaunch(finalLaunchAction);
            }

            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamAiId
                  ? {
                      ...m,
                      isStreaming: false,
                      launchAction: finalLaunchAction ? { ...finalLaunchAction } : m.launchAction,
                    }
                  : m
              )
            );

            const persistedConvId = await userPersistPromise.catch(() => null);
            if (user && persistedConvId && !isEphemeral) {
              const streamAiIso = new Date().toISOString();
              pendingCreatedMsgIdsRef.current.set(streamAiId, Date.now() + 20000);
              const fs = await getFirestoreService();
              const savedAiId = await fs.addMessage(persistedConvId, user.uid, {
                id: streamAiId,
                createdAtIso: streamAiIso,
                role: 'model',
                content: fullText,
                model: streamModel,
                groundingLinks:
                  streamGroundingLinks.length > 0 ? streamGroundingLinks : undefined,
                launchAction: finalLaunchAction ? { ...finalLaunchAction } : undefined,
              }).catch((persistErr) => {
                console.warn('Stream AI message Firestore sync warning:', persistErr);
                return '';
              });
              if (savedAiId) {
                reconcileLocalMessageId(streamAiId, savedAiId);
                triggerWebToAndroidSync(persistedConvId, ['conversations', 'messages']);
              }
            } else {
              setGuestMessages((prev) =>
                prev.map((m) =>
                  m.id === streamAiId
                    ? {
                        ...m,
                        content: fullText,
                        model: streamModel,
                        groundingLinks: streamGroundingLinks,
                        isStreaming: false,
                        launchAction: finalLaunchAction ? { ...finalLaunchAction } : m.launchAction,
                      }
                    : m
                )
              );
            }

            // Play Gemini AI Voice Engine
            if (isVoiceAuto) {
              speechService.speak(fullText, {
                messageId: streamAiId,
                speed: settings.speechSpeed || '1x',
                voiceName: activeVoiceName,
                personaId: settings.voicePersona || 'wanita',
                ttsModel: settings.ttsModel || 'gemini-3.8-flash-lite-tts',
              });
            }

            if (!isEphemeralSession) {
              triggerDeepMemoryExtraction(safeContent, fullText, historyTurns);
            }

            streamedSuccess = true;
            return;
          } else {
            // Clean up empty placeholder if no content arrived
            setMessages((prev) => prev.filter((m) => m.id !== streamAiId));
            setGuestMessages((prev) => prev.filter((m) => m.id !== streamAiId));
          }
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== streamAiId));
          setGuestMessages((prev) => prev.filter((m) => m.id !== streamAiId));
        }
      } catch (streamErr) {
        console.warn('Streaming interrupted:', streamErr);
        // Smart Mid-Stream Recovery: NEVER wipe partial text or duplicate request if chunks already arrived
        if (fullText.trim().length > 0) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamAiId
                ? {
                    ...m,
                    content: fullText,
                    model: streamModel,
                    groundingLinks: streamGroundingLinks.length > 0 ? streamGroundingLinks : m.groundingLinks,
                    isStreaming: false,
                    isIncomplete: true,
                  }
                : m
            )
          );
          setGuestMessages((prev) =>
            prev.map((m) =>
              m.id === streamAiId
                ? {
                    ...m,
                    content: fullText,
                    model: streamModel,
                    isStreaming: false,
                    isIncomplete: true,
                  }
                : m
            )
          );
          const persistedConvId = await userPersistPromise.catch(() => null);
          if (user && persistedConvId && !isEphemeral) {
            const recoveryIso = new Date().toISOString();
            pendingCreatedMsgIdsRef.current.set(streamAiId, Date.now() + 20000);
            const fs = await getFirestoreService();
            await fs.addMessage(persistedConvId, user.uid, {
              id: streamAiId,
              createdAtIso: recoveryIso,
              role: 'model',
              content: fullText,
              model: streamModel,
            })
              .then((savedId) => {
                reconcileLocalMessageId(streamAiId, savedId);
                triggerWebToAndroidSync(persistedConvId, ['conversations', 'messages']);
              })
              .catch(() => {});
          }
          streamedSuccess = true;
          return;
        }
        setMessages((prev) => prev.filter((m) => m.id !== streamAiId));
        setGuestMessages((prev) => prev.filter((m) => m.id !== streamAiId));
      }

      if (definitiveStreamError) {
        throw new Error(definitiveStreamError);
      }

      if (!streamedSuccess) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('Koneksi internet terputus. Silakan periksa jaringan Anda lalu coba kembali.');
        }
        setIsLoading(true);
        setAiRequestPhase('reconnecting');
        let response: Response | null = null;
        let lastNetworkErr: any = null;

        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            if (attempt > 0) {
              await new Promise((r) => setTimeout(r, adaptiveProfile.streamRetryDelayMs));
            }
            response = await authFetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messages: historyTurns,
                mode,
                systemInstruction: customSystemInstruction,
                location: userLocation,
                withVoice: isVoiceAuto,
                voiceName: activeVoiceName,
                personaId: settings.voicePersona || 'wanita',
                webSearch: effectiveWebSearch,
              allowEmojis,
              deviceTime: buildClientDeviceTime(),
              userMemories,
                userName: activeUserName,
                activeConnectors,
                autonomousMode: Boolean(settings.autonomousMode),
                networkMode: effectiveServerNetworkMode,
                planTier: resolvedPlanTier,
                thinkingEffort: readSavedThinkingEffort(),
              }),
            });
            if (response.ok || (response.status >= 400 && response.status < 500)) break;
          } catch (netErr: any) {
            lastNetworkErr = netErr;
          }
        }

        if (!response) {
          throw new Error(
            lastNetworkErr?.message && !/failed to fetch|load failed/i.test(lastNetworkErr.message)
              ? lastNetworkErr.message
              : 'Koneksi ke server terputus sementara atau ukuran lampiran terlalu besar. Silakan coba kirim ulang.'
          );
        }

        const ct = response.headers.get('content-type') || '';
        if (!response.ok) {
          let errMessage = 'Gagal mengambil jawaban AI.';
          try {
            if (ct.includes('application/json')) {
              const errData = await response.json();
              if (errData.error) errMessage = errData.error;
            } else if (response.status === 429) {
              errMessage = 'Terlalu banyak permintaan. Tunggu 1 menit lalu coba kembali.';
            } else if (response.status === 503) {
              errMessage = 'Layanan AI sedang sibuk (503).';
            } else if (response.status >= 500) {
              errMessage = 'Server AI sedang mengalami gangguan sementara (500).';
            } else {
              errMessage = `Server merespon dengan status ${response.status}.`;
            }
          } catch {}
          throw new Error(errMessage);
        }

        let data: any = {};
        if (ct.includes('application/json')) {
          data = await response.json();
        } else {
          throw new Error('Format balasan server tidak sesuai.');
        }

        const finalLaunchAction = launchAction || detectLaunchAction(data.text || '');
        if (finalLaunchAction && !launchAction) {
          setActiveConnectingAction(finalLaunchAction);
          executeLaunch(finalLaunchAction);
        }

        const persistedConvId = await userPersistPromise.catch(() => null);
        const citedFallbackText = injectGroundingCitations(
          data.text || 'Tidak ada teks yang dihasilkan.',
          data.groundingLinks,
          data.groundingSupports
        );
        const fallbackAiId =
          user && persistedConvId && !isEphemeral ? createClientDocId('msg') : `ai_${Date.now()}`;
        const fallbackAiIso = new Date().toISOString();
        const modelMessageObj: Message = {
          id: fallbackAiId,
          conversationId: persistedConvId || currentConvId || 'guest_conv',
          userId: user ? user.uid : 'guest',
          role: 'model',
          content: citedFallbackText,
          model: data.model,
          mode,
          groundingLinks: data.groundingLinks,
          audioUri: data.audioUrl,
          launchAction: finalLaunchAction ? { ...finalLaunchAction } : undefined,
          createdAt: new Date(fallbackAiIso),
          createdAtIso: fallbackAiIso,
        };

        if (user && persistedConvId && !isEphemeral) {
          pendingCreatedMsgIdsRef.current.set(fallbackAiId, Date.now() + 20000);
          const fs = await getFirestoreService();
          const savedId = await fs.addMessage(persistedConvId, user.uid, {
            id: fallbackAiId,
            createdAtIso: fallbackAiIso,
            role: 'model',
            content: modelMessageObj.content,
            model: modelMessageObj.model,
            groundingLinks: modelMessageObj.groundingLinks,
            audioUri: modelMessageObj.audioUri,
            launchAction: modelMessageObj.launchAction ? { ...modelMessageObj.launchAction } : undefined,
          }).catch((persistErr) => {
            console.warn('Fallback AI message Firestore sync warning:', persistErr);
            return '';
          });
          if (savedId) {
            appendSavedCloudMessage(savedId, modelMessageObj);
            triggerWebToAndroidSync(persistedConvId, ['conversations', 'messages']);
          } else {
            setMessages((prev) => [...prev, modelMessageObj]);
          }
        } else {
          setGuestMessages((prev) => [...prev, modelMessageObj]);
          setMessages((prev) => [...prev, modelMessageObj]);
        }

        // Auto TTS voice readout if enabled
        if (isVoiceAuto && modelMessageObj.content) {
          if (data.audioUrl) {
            speechService.playAudioDirectly(data.audioUrl, {
              messageId: modelMessageObj.id,
              speed: settings.speechSpeed || '1x',
              personaId: settings.voicePersona || 'wanita',
            });
          } else {
            speechService.speak(modelMessageObj.content, {
              messageId: modelMessageObj.id,
              speed: settings.speechSpeed || '1x',
              voiceName: activeVoiceName,
              personaId: settings.voicePersona || 'wanita',
              ttsModel: settings.ttsModel || 'gemini-3.8-flash-lite-tts',
            });
          }
        }

        if (!isEphemeralSession) {
          triggerDeepMemoryExtraction(safeContent, modelMessageObj.content, historyTurns);
        }
      }
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== streamAiId));
      setGuestMessages((prev) => prev.filter((m) => m.id !== streamAiId));
      const rawMsg = err?.message || 'Koneksi gagal';
      const friendlyMsg = /failed to fetch|load failed|networkerror/i.test(rawMsg)
        ? 'Koneksi ke server terputus sementara atau ukuran lampiran melebihi batas jaringan. Silakan coba kirim ulang.'
        : rawMsg;
      console.warn('Notice during message exchange:', rawMsg);
      const permErrAiId =
        user && resolvedConvId && !isEphemeral ? createClientDocId('msg') : `err_${Date.now()}`;
      const errAiIso = new Date().toISOString();
      const errorMessageObj: Message = {
        id: permErrAiId,
        conversationId: resolvedConvId || 'guest_conv',
        userId: user ? user.uid : 'guest',
        role: 'model',
        content: `Mohon maaf, terjadi kendala saat memproses permintaan Anda: ${friendlyMsg}. Silakan coba lagi.`,
        model: 'system',
        createdAt: new Date(errAiIso),
        createdAtIso: errAiIso,
      };

      if (user && resolvedConvId && !isEphemeral) {
        pendingCreatedMsgIdsRef.current.set(permErrAiId, Date.now() + 20000);
        const fs = await getFirestoreService();
        const savedId = await fs.addMessage(resolvedConvId, user.uid, {
          id: permErrAiId,
          createdAtIso: errAiIso,
          role: 'model',
          content: errorMessageObj.content,
          model: 'system',
        }).catch(() => '');
        if (savedId) {
          appendSavedCloudMessage(savedId, errorMessageObj);
          triggerWebToAndroidSync(resolvedConvId, ['conversations', 'messages']);
        } else {
          setMessages((prev) => [...prev, errorMessageObj]);
        }
      } else {
        setGuestMessages((prev) => [...prev, errorMessageObj]);
        setMessages((prev) => [...prev, errorMessageObj]);
      }
    } finally {
      setActiveConnectingAction(null);
      setIsLoading(false);
      setAiRequestPhase('idle');
    }
  };

  // Handler: Continue truncated/interrupted AI response from partial text without repeating
  const handleContinueMessage = async (incompleteMsg: Message) => {
    if (isLoading) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === incompleteMsg.id ? { ...m, isIncomplete: false } : m))
    );
    const tail = incompleteMsg.content.trim().slice(-140);
    const continuePrompt =
      settings.language === 'English'
        ? `Continue your previous response directly from where it cut off without repeating earlier text. Ending snippet:\n"...${tail}"`
        : `Lanjutkan jawabanmu sebelumnya secara langsung dari bagian terakhir berikut tanpa mengulang kalimat awal:\n"...${tail}"`;
    await handleSendMessage(
      continuePrompt,
      incompleteMsg.mode || activeMode,
      undefined,
      undefined,
      false
    );
  };

  // Auto-flush locally queued offline messages once internet connection recovers
  useEffect(() => {
    const activeUid = user?.uid || 'guest';
    const pendingForUser = outboxItems.filter((item) => item.userId === activeUid);
    if (
      !networkSnapshot.online ||
      networkSnapshot.mode === 'offline' ||
      pendingForUser.length === 0 ||
      isLoading ||
      isFlushingOutboxRef.current
    ) {
      return;
    }

    const nextItem = pendingForUser[0];
    isFlushingOutboxRef.current = true;
    setOutboxItems(removeOfflineOutboxItem(nextItem.id));

    handleSendMessage(
      nextItem.content,
      nextItem.mode,
      undefined,
      undefined,
      nextItem.webSearchEnabled,
      {
        skipUserAppend: true,
        replayQueueId: nextItem.id,
        localMessageIdToUpdate: nextItem.localMessageId,
        targetConvId: nextItem.conversationId,
      }
    ).finally(() => {
      isFlushingOutboxRef.current = false;
    });
  }, [networkSnapshot.online, networkSnapshot.mode, outboxItems, isLoading, user?.uid]);

  const connectionUiStatus: ConnectionUiStatus =
    !networkSnapshot.online || networkSnapshot.mode === 'offline'
      ? 'offline'
      : aiRequestPhase === 'reconnecting'
      ? 'reconnecting'
      : aiRequestPhase === 'waiting'
      ? 'waiting'
      : networkSnapshot.mode === 'slow' || networkSnapshot.mode === 'very-slow'
      ? 'slow'
      : 'connected';

  const lowMotionMode =
    networkSnapshot.mode === 'slow' ||
    networkSnapshot.mode === 'very-slow' ||
    networkSnapshot.mode === 'offline';

  const activeOutboxCount = outboxItems.filter(
    (item) => item.userId === (user?.uid || 'guest')
  ).length;

  const liveConvCreatePromiseRef = useRef<Promise<string | null> | null>(null);

  const handleCommitLiveTurn = async (role: 'user' | 'model', text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    const isEphemeral = Boolean(settings.temporaryChat) || settings.saveChatHistory === false;
    let convId: string | null = isEphemeral ? null : activeConvIdRef.current;

    if (user && !convId && !isEphemeral) {
      if (!liveConvCreatePromiseRef.current) {
        const titleSnippet =
          cleanText.length > 35 ? cleanText.slice(0, 35) + '...' : cleanText || 'Maria Live';
        liveConvCreatePromiseRef.current = getFirestoreService()
          .then((fs) => fs.createConversation(user.uid, titleSnippet, 'general'))
          .then((newId) => {
            if (newId) {
              activeConvIdRef.current = newId;
              setActiveConvId(newId);
              return newId;
            }
            return null;
          })
          .catch(() => null)
          .finally(() => {
            liveConvCreatePromiseRef.current = null;
          });
      }
      convId = await liveConvCreatePromiseRef.current;
    }

    if (
      settings.memoryEnabled !== false &&
      settings.autoMemoryExtraction !== false &&
      !isEphemeral &&
      role === 'user'
    ) {
      userMemoryService.extractFromUserText(cleanText);
      triggerDeepMemoryExtraction(cleanText);
    }

    const liveMsgId =
      user && !isEphemeral && convId
        ? createClientDocId('msg')
        : `${role === 'user' ? 'usr' : 'ai'}_live_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 6)}`;
    const liveIso = new Date().toISOString();
    const msgObj: Message = {
      id: liveMsgId,
      conversationId: convId || 'guest_conv',
      userId: user ? user.uid : 'guest',
      role,
      content: cleanText,
      ...(role === 'model' ? { model: 'gemini-3.8-live' } : {}),
      createdAt: new Date(liveIso),
      createdAtIso: liveIso,
    };

    if (user && !isEphemeral && convId) {
      pendingCreatedMsgIdsRef.current.set(liveMsgId, Date.now() + 20000);
    }
    setMessages((prev) => [...prev, msgObj]);
    if (!user || isEphemeral || !convId) {
      setGuestMessages((prev) => [...prev, msgObj]);
    } else {
      const fs = await getFirestoreService();
      await fs.addMessage(convId, user.uid, {
        id: liveMsgId,
        createdAtIso: liveIso,
        role,
        content: cleanText,
        ...(role === 'model' ? { model: 'gemini-3.8-live' } : {}),
      })
        .then((savedId) => {
          reconcileLocalMessageId(msgObj.id, savedId);
          triggerWebToAndroidSync(convId, ['conversations', 'messages']);
        })
        .catch((err) => {
          console.warn('Failed to persist live transcript message:', err);
        });
    }
  };

  const livePersonaObj = VOICE_PERSONAS.find(
    (p) => p.id === (settings.voicePersona || 'wanita')
  );
  const activeLiveVoiceName =
    livePersonaObj?.geminiVoice || settings.geminiVoice || 'Aoede';
  const activeLiveUserName = resolveUserAccountName(user, settings);
  const activeLiveMemories =
    settings.memoryEnabled !== false
      ? userMemoryService.getFormattedMemoryPrompt(activeLiveUserName, {
          userBio: settings.userBio,
          responsePreferences: settings.responsePreferences,
          memorySummary: settings.memorySummary,
        })
      : '';

  const isEnApp = settings.language === 'English';

  const sendMessageRef = useRef(handleSendMessage);
  sendMessageRef.current = handleSendMessage;
  const newConvRef = useRef(handleNewConversation);
  newConvRef.current = handleNewConversation;

  useEffect(() => {
    return registerMariaWebMcpTools({
      onAskMaria: async (prompt, mode = 'search') => {
        setActiveView('chat');
        await sendMessageRef.current(prompt, mode);
      },
      onNewChat: () => {
        setActiveView('chat');
        newConvRef.current();
      },
    });
  }, []);

  return (
    <LanguageProvider language={settings.language || 'Indonesia'}>
    <div className="flex flex-col h-[100dvh] w-screen overflow-hidden font-sans bg-white text-slate-900 dark:bg-[#0e0f12] dark:text-white">
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-[100] w-full bg-amber-100 border-b border-amber-300 text-amber-950 px-4 py-2 text-xs sm:text-sm text-center shrink-0"
        >
          Google Maps Platform quota reached. If you are the app owner,{' '}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold hover:text-amber-900"
          >
            visit maps developer site
          </a>{' '}
          for instructions to update your account.
        </div>
      )}
      <div className="flex flex-1 min-h-0 w-full overflow-hidden">
      {/* Navigation Sidebar */}
      {hasMountedSidebar && (
        <Suspense fallback={null}>
          <Sidebar
            conversations={conversations}
            isLoadingConversations={isConversationsLoading}
            activeConvId={activeConvId}
            onSelectConversation={(id) => {
              activeConvIdRef.current = id;
              setActiveConvId(id);
              setActiveView('chat');
            }}
            onNewConversation={handleNewConversation}
            onDeleteConversation={handleDeleteConversation}
            onRenameConversation={handleRenameConversation}
            onTogglePinConversation={handleTogglePinConversation}
            onArchiveConversation={handleArchiveConversation}
            isOpen={isSidebarOpen}
            onClose={() => setIsSidebarOpen(false)}
            activeView={activeView}
            onNavigateView={(view) => setActiveView(view)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenNotebook={(notebookId) => {
              if (notebookId) setSelectedNotebookId(notebookId);
              setActiveView('notebooks');
            }}
            onCreateNotebook={handleCreateNotebookFromSidebar}
            activeProjectName={activeProject?.name || null}
            isPlus={Boolean(settings.isPlus)}
            plusPlan={resolvedPlanTier}
            onOpenPlusModal={() => setIsPlusModalOpen(true)}
            hasMoreConversations={hasMoreConversations}
            isLoadingMoreConversations={isLoadingMoreConversations}
            onLoadMoreConversations={handleLoadMoreConversations}
          />
        </Suspense>
      )}

      {/* Main Workspace */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-white dark:bg-[#0e0f12]">
        {activeView === 'chat' && (
          <ChatArea
            activeConversation={activeConversation}
            messages={messages}
            isLoading={isLoading}
            isLoadingMessages={isMessagesLoading}
            activeMode={activeMode}
            onModeChange={(m) => setActiveMode(m)}
            onSendMessage={handleSendMessage}
            onNewConversation={handleNewConversation}
            onDeleteConversation={handleDeleteConversation}
            onRenameConversation={handleRenameConversation}
            onTogglePinConversation={handleTogglePinConversation}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
            onOpenScienceScout={() => setIsScienceScoutOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            speechSpeed={settings.speechSpeed || '1x'}
            voicePersona={settings.voicePersona || 'wanita'}
            onSelectVoicePersona={(p) => {
              const personaObj = VOICE_PERSONAS.find((item) => item.id === p);
              handleUpdateSettings({
                voicePersona: p,
                ...(personaObj?.geminiVoice ? { geminiVoice: personaObj.geminiVoice } : {}),
              });
            }}
            onEditMessage={handleEditMessage}
            onRegenerateMessage={handleRegenerateMessage}
            userPhoto={user?.photoURL}
            userName={user?.displayName}
            activeConnectingAction={activeConnectingAction}
            onOpenImageStudio={handleOpenImageStudio}
            onOpenMusicVoice={() => setIsMusicVoiceOpen(true)}
            onOpenCanvasCode={() => setIsCanvasCodeOpen(true)}
            onOpenBrowser={(url, query) => {
              setBrowserInitialUrl(url || null);
              setBrowserInitialQuery(query || null);
              setIsBrowserOpen(true);
            }}
            onOpenMaps={() => setIsMapsOpen(true)}
            isPlus={Boolean(settings.isPlus)}
            plusPlan={resolvedPlanTier}
            onOpenPlusModal={() => setIsPlusModalOpen(true)}
            enterToSend={Boolean(settings.enterToSend)}
            voiceLanguage={settings.voiceLanguage || 'auto'}
            webSearchDefault={settings.webSearchDefault !== false}
            homepageSuggestions={settings.homepageSuggestions !== false}
            temporaryChat={Boolean(settings.temporaryChat)}
            onArchiveConversation={handleArchiveConversation}
            onSaveImageToLibrary={handleSaveImageFromChat}
            liveConfig={{
              voiceName: activeLiveVoiceName,
              customInstruction: buildSettingsSystemAddendum(settings),
              userMemories: activeLiveMemories,
              userName: activeLiveUserName,
              allowEmojis: shouldAllowEmojis(settings),
              voiceLanguage: settings.voiceLanguage || 'auto',
              appLanguage: settings.language || 'Indonesia',
            }}
            onCommitLiveTurn={handleCommitLiveTurn}
            onLiveStateChange={setIsLiveActive}
            onChangeLiveVoice={(voiceName) => {
              const matchedPersona = VOICE_PERSONAS.find((item) => item.geminiVoice === voiceName);
              if (matchedPersona) {
                handleUpdateSettings({
                  geminiVoice: matchedPersona.geminiVoice,
                  voicePersona: matchedPersona.id,
                });
              }
            }}
            spyGuardAlert={
              manualSpyGuardAlert ||
              analyzeMariaContext({
                messages,
                isLoading,
                isStreaming: messages.some((m) => m.role === 'model' && m.isStreaming),
                isSpeaking: false,
                activeView,
                manualSpyGuardAlert,
              }).spyGuardThreat
            }
            liveMood={
              analyzeMariaContext({
                messages,
                isLoading,
                isStreaming: messages.some((m) => m.role === 'model' && m.isStreaming),
                isSpeaking: false,
                activeView,
                manualSpyGuardAlert,
              }).mood
            }
            connectionStatus={connectionUiStatus}
            outboxCount={activeOutboxCount}
            lowMotionMode={lowMotionMode}
            onContinueMessage={handleContinueMessage}
            hasOlderMessages={hasOlderMessages}
            isLoadingOlderMessages={isLoadingOlderMessages}
            onLoadOlderMessages={handleLoadOlderMessages}
            onOpenCookiePreferences={() => setIsCookiePrefsOpen(true)}
          />
        )}

        {activeView === 'library' && (
          <Suspense fallback={null}>
            <LibraryArea
              items={libraryItems}
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onDeleteItem={handleDeleteLibraryItem}
              onRestoreArchivedChat={handleRestoreArchivedChat}
              onOpenImageStudio={handleOpenImageStudio}
              onSendImageToChat={(imageUrl, prompt, model) => {
                setActiveView('chat');
                handleSendStudioImageToChat(imageUrl, prompt, model);
              }}
              onSelectPrompt={(prompt) => {
                setActiveView('chat');
                handleSendMessage(prompt, 'general');
              }}
              hasMoreItems={hasMoreLibraryItems}
              isLoadingMoreItems={isLoadingMoreLibraryItems}
              onLoadMoreItems={handleLoadMoreLibraryItems}
            />
          </Suspense>
        )}

        {activeView === 'discover' && (
          <Suspense fallback={null}>
            <DiscoverArea
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onLaunchAgent={(prompt) => {
                handleNewConversation();
                setActiveView('chat');
                handleSendMessage(prompt, 'thinking');
              }}
            />
          </Suspense>
        )}

        {activeView === 'notebooks' && (
          <Suspense fallback={null}>
            <NotebookArea
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              selectedNotebookId={selectedNotebookId}
              onSendPromptToChat={(prompt) => {
                setActiveView('chat');
                handleSendMessage(prompt, 'thinking');
              }}
            />
          </Suspense>
        )}

        {activeView === 'images' && (
          <Suspense fallback={null}>
            <ImagesArea
              messages={messages}
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onOpenImageStudio={handleOpenImageStudio}
              onMoveImageToLibrary={handleMoveImageToLibrary}
              onMoveAllImagesToLibrary={handleMoveAllImagesToLibrary}
              onOpenLibrary={() => setActiveView('library')}
              onSendImageToChat={(imageUrl, prompt, model) => {
                setActiveView('chat');
                handleSendStudioImageToChat(imageUrl, prompt, model);
              }}
            />
          </Suspense>
        )}

        {activeView === 'projects' && (
          <Suspense fallback={null}>
            <ProjectsArea
              activeProjectId={activeProject?.id || null}
              onSelectActiveProject={setActiveProject}
              onStartProjectChat={(project) => {
                setActiveProject(project);
                handleNewConversation();
                setActiveView('chat');
              }}
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
            />
          </Suspense>
        )}

        {activeView === 'plugins' && (
          <Suspense fallback={null}>
            <PluginsArea
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onLaunchConnectorPrompt={(prompt) => {
                setActiveView('chat');
                handleSendMessage(prompt, 'general');
              }}
              onOpenScienceScout={() => setIsScienceScoutOpen(true)}
              onOpenImageStudio={() => handleOpenImageStudio()}
              onOpenCanvasCode={() => setIsCanvasCodeOpen(true)}
              onNavigateView={(view) => setActiveView(view)}
            />
          </Suspense>
        )}

        {activeView === 'students' && (
          <Suspense fallback={null}>
            <StudentsArea
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onStartTutorChat={(prompt) => {
                handleNewConversation();
                setActiveView('chat');
                handleSendMessage(prompt, 'thinking');
              }}
            />
          </Suspense>
        )}

        {activeView === 'skills' && (
          <Suspense fallback={null}>
            <SkillsArea
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onRunSkillInChat={(skill: SkillItem, taskInput: string) => {
                const fullPrompt = taskInput.trim()
                  ? `${skill.promptTemplate}\n\nTugas:\n${taskInput.trim()}`
                  : skill.promptTemplate;
                handleNewConversation();
                setActiveView('chat');
                handleSendMessage(fullPrompt, 'thinking');
              }}
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onNavigateView={(view) => setActiveView(view)}
            />
          </Suspense>
        )}

        {activeView === 'video' && (
          <Suspense fallback={null}>
            <VideoArea
              onBackToChat={() => setActiveView('chat')}
              onOpenSidebar={() => setIsSidebarOpen(true)}
              onAnalyzeVideoInChat={(prompt, attachment) => {
                setActiveView('chat');
                handleSendMessage(prompt, 'general', undefined, [attachment], false);
              }}
              onSendPromptToChat={(prompt) => {
                setActiveView('chat');
                handleSendMessage(prompt, 'general');
              }}
            />
          </Suspense>
        )}
      </main>

      {/* Science Scout Modal */}
      {isScienceScoutOpen && (
        <Suspense fallback={null}>
          <ScienceScoutModal
            isOpen={isScienceScoutOpen}
            onClose={() => setIsScienceScoutOpen(false)}
            onSelectPrompt={(prompt) => {
              setActiveMode('science');
              setActiveView('chat');
              handleSendMessage(prompt, 'science');
            }}
          />
        </Suspense>
      )}

      {/* Settings Dashboard */}
      {isSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsDashboard
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            onClearHistoryRequest={() => setIs2FAOpen(true)}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onOpenPlusModal={() => setIsPlusModalOpen(true)}
            onOpenPluginsDirectory={() => setActiveView('plugins')}
            conversations={conversations}
            messages={messages}
            libraryItems={libraryItems}
            onDeleteLibraryItem={handleDeleteLibraryItem}
            onOpenCookiePreferences={() => setIsCookiePrefsOpen(true)}
            onSendStorageItemsToChat={async (payload) => {
              setIsSettingsOpen(false);
              setActiveView('chat');
              const builtAttachments: MediaAttachment[] = [];

              for (const media of payload.mediaItems) {
                const keyCandidate = media.localKeys[0] || media.name;
                let fileUri = getMediaFileUri(keyCandidate) || getMediaFileUri(media.name);
                let base64Data = '';

                if (media.mediaType === 'video') {
                  if (!fileUri) {
                    const blob =
                      (await resolveOriginalBlob(keyCandidate)) ||
                      (await resolveOriginalBlob(media.name));
                    if (blob) {
                      try {
                        const up = await uploadMediaToGemini(blob, media.name, media.mimeType);
                        fileUri = up.fileUri;
                        storeMediaFileUri(keyCandidate, fileUri);
                      } catch {
                        if (blob.size <= 10 * 1024 * 1024) {
                          const dataUrl = await readFileAsDataUrl(blob as File);
                          base64Data = extractBase64(dataUrl);
                        }
                      }
                    }
                  }
                } else if (media.mediaType === 'document') {
                  const blob =
                    (await resolveOriginalBlob(keyCandidate)) ||
                    (await resolveOriginalBlob(media.name));
                  if (blob && blob.size > 6 * 1024 * 1024) {
                    if (!fileUri) {
                      try {
                        const up = await uploadMediaToGemini(blob, media.name, media.mimeType);
                        fileUri = up.fileUri;
                        storeMediaFileUri(keyCandidate, fileUri);
                      } catch {
                        if (blob.size <= 10 * 1024 * 1024) {
                          const dataUrl = await readFileAsDataUrl(blob as File);
                          base64Data = extractBase64(dataUrl);
                        }
                      }
                    }
                  } else {
                    base64Data =
                      (await resolveMediaBase64(keyCandidate)) ||
                      (await resolveMediaBase64(media.name)) ||
                      '';
                    if (!base64Data && blob) {
                      const dataUrl = await readFileAsDataUrl(blob as File);
                      base64Data = extractBase64(dataUrl);
                    }
                    if (!base64Data && media.previewUrl?.startsWith('data:')) {
                      base64Data = extractBase64(media.previewUrl);
                    }
                    if (!base64Data && media.noteText) {
                      try {
                        const utf8Bytes = new TextEncoder().encode(media.noteText);
                        let bin = '';
                        utf8Bytes.forEach((b) => {
                          bin += String.fromCharCode(b);
                        });
                        base64Data = btoa(bin);
                      } catch {}
                    }
                  }
                } else {
                  base64Data =
                    (await resolveMediaBase64(keyCandidate)) ||
                    (await resolveMediaBase64(media.name)) ||
                    '';
                  if (!base64Data && media.previewUrl?.startsWith('data:')) {
                    base64Data = extractBase64(media.previewUrl);
                  }
                }

                builtAttachments.push({
                  id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  name: media.name,
                  size: media.sizeBytes,
                  mimeType: media.mimeType,
                  type: media.mediaType === 'document' ? 'file' : media.mediaType,
                  previewUrl: media.previewUrl,
                  originalUrl: media.previewUrl,
                  base64Data,
                  fileUri,
                });
              }

              const promptParts: string[] = [];
              if (payload.memoryTexts.length > 0) {
                promptParts.push(
                  settings.language === 'English'
                    ? `Please review and use these memory notes:\n${payload.memoryTexts.map((t) => `- ${t}`).join('\n')}`
                    : `Tolong bahas dan gunakan catatan file memory berikut:\n${payload.memoryTexts.map((t) => `- ${t}`).join('\n')}`
                );
              }
              if (builtAttachments.length > 0 && promptParts.length === 0) {
                const hasDoc = builtAttachments.some((a) => a.type === 'file');
                promptParts.push(
                  settings.language === 'English'
                    ? `Analyze ${builtAttachments.length > 1 ? 'these files' : builtAttachments[0].name} from Storage.`
                    : hasDoc
                    ? `Tolong baca dan analisis ${builtAttachments.length > 1 ? `${builtAttachments.length} file dari Storage` : `dokumen ${builtAttachments[0].name}`} ini.`
                    : `Tolong analisis ${builtAttachments.length > 1 ? `${builtAttachments.length} media` : builtAttachments[0].name} dari Storage ini.`
                );
              }

              await handleSendMessage(
                promptParts.join('\n\n'),
                'general',
                undefined,
                builtAttachments.length > 0 ? builtAttachments : undefined,
                true
              );
            }}
          />
        </Suspense>
      )}

      {/* 2FA Security Modal for Purging History */}
      {is2FAOpen && (
        <Suspense fallback={null}>
          <TwoFactorModal
            isOpen={is2FAOpen}
            onClose={() => setIs2FAOpen(false)}
            title={isEnApp ? '2FA Security Authentication' : 'Otentikasi Keamanan 2FA'}
            description={
              isEnApp
                ? 'Enter your 6-digit security PIN to confirm permanent deletion of all chat history from Cloud Firestore.'
                : 'Masukkan PIN keamanan 6-digit untuk mengonfirmasi penghapusan seluruh riwayat obrolan secara permanen dari server database Cloud Firestore.'
            }
            expectedPin={settings.securityPin}
            onConfirm={handleConfirmPurgeAllHistory}
          />
        </Suspense>
      )}

      {/* Maria AI Image Creation & Editing Studio */}
      {isImageStudioOpen && (
        <Suspense fallback={null}>
          <ImageStudioModal
            isOpen={isImageStudioOpen}
            onClose={() => setIsImageStudioOpen(false)}
            onSendToChat={handleSendStudioImageToChat}
            initialBaseImage={studioBaseImage}
            initialPrompt={studioPrompt}
          />
        </Suspense>
      )}

      {/* Maria AI Music & Voice Audio Studio Modal */}
      {isMusicVoiceOpen && (
        <Suspense fallback={null}>
          <MusicVoiceModal
            isOpen={isMusicVoiceOpen}
            onClose={() => setIsMusicVoiceOpen(false)}
            onSendToChat={(prompt) => {
              handleSendMessage(prompt, 'general');
            }}
          />
        </Suspense>
      )}

      {/* Maria AI Interactive Canvas & Code Modal */}
      {isCanvasCodeOpen && (
        <Suspense fallback={null}>
          <CanvasCodeModal
            isOpen={isCanvasCodeOpen}
            onClose={() => setIsCanvasCodeOpen(false)}
            onSendToChat={(content) => {
              handleSendMessage(content, 'general');
            }}
          />
        </Suspense>
      )}

      {/* Maria Built-in Safe Web Browser */}
      {isBrowserOpen && (
        <Suspense fallback={null}>
          <MariaBrowserModal
            isOpen={isBrowserOpen}
            initialUrl={browserInitialUrl}
            initialQuery={browserInitialQuery}
            onClose={() => {
              setIsBrowserOpen(false);
              setBrowserInitialUrl(null);
              setBrowserInitialQuery(null);
            }}
            onAskMariaWithContext={(prompt, webSearch) => {
              handleSendMessage(prompt, webSearch ? 'search' : 'general', undefined, undefined, Boolean(webSearch));
            }}
          />
        </Suspense>
      )}

      {/* Maria Interactive Google Maps Platform View */}
      {isMapsOpen && (
        <Suspense fallback={null}>
          <MariaMapsModal
            isOpen={isMapsOpen}
            onClose={() => setIsMapsOpen(false)}
            onAskMariaWithPlace={(prompt) => {
              handleSendMessage(prompt, 'maps', undefined, undefined, false);
            }}
          />
        </Suspense>
      )}

      {/* Maria PLUS Subscription & Plan Upgrade Modal */}
      {isPlusModalOpen && (
        <Suspense fallback={null}>
          <MariaPlusModal
            isOpen={isPlusModalOpen}
            onClose={() => setIsPlusModalOpen(false)}
            isPlus={Boolean(settings.isPlus)}
            currentPlan={resolvedPlanTier}
            proMultiplier={settings.proMultiplier || 100}
            onSelectPlan={handleSelectPlan}
            onTogglePlus={handleTogglePlus}
          />
        </Suspense>
      )}

      {/* Context-Aware Sparkle Companion Dock — visible only while Live Mode is active */}
      {isLiveActive && (
        <Suspense fallback={null}>
          <MariaCompanionDock
            messages={messages}
            isLoading={isLoading}
            activeView={activeView}
            isLiveActive={isLiveActive}
            manualSpyGuardAlert={manualSpyGuardAlert}
            onToggleSpyGuardAlert={() => setManualSpyGuardAlert((prev) => !prev)}
          />
        </Suspense>
      )}

      {/* Global Non-Blocking Feedback Toast */}
      {globalToast && (
        <div className="fixed bottom-5 right-4 sm:right-6 z-50 max-w-sm px-4 py-3 rounded-2xl bg-white dark:bg-[#171b28] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700/80 shadow-2xl flex items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
          <span className="leading-snug">{globalToast.message}</span>
          {globalToast.actionLabel && globalToast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = globalToast.onAction;
                setGlobalToast(null);
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shrink-0 cursor-pointer"
            >
              {globalToast.actionLabel}
            </button>
          )}
        </div>
      )}

      {/* Cookie Consent Notice & Preferences Modal */}
      <CookieConsentBanner
        isPreferencesOpen={isCookiePrefsOpen}
        onOpenPreferences={() => setIsCookiePrefsOpen(true)}
        onClosePreferences={() => setIsCookiePrefsOpen(false)}
      />
      </div>
    </div>
    </LanguageProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}
