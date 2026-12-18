import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Settings,
  Brain,
  Volume2,
  VolumeX,
  Loader2,
  Shield,
  Layers,
  User,
  Moon,
  Sun,
  Check,
  Sparkles,
  Download,
  Trash2,
  ExternalLink,
  Plus,
  Search,
  Bell,
  Lock,
  Info,
  Sliders,
  Database,
  ChevronDown,
  ChevronUp,
  HardDrive,
  FileText,
  Image as ImageIcon,
  Video,
  Upload,
  RefreshCw,
  Eye,
  Cloud,
  ArrowLeft,
  ChevronRight,
  CheckSquare,
  MessageSquare,
  Copy,
  MoreVertical,
  RotateCw,
  Pencil,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { getExternalLegalDocUrl, handleExternalLegalDocClick, LegalDocPath } from '../lib/externalDocs.ts';
import { UserSettings, UserMemory, Conversation, Message, MemorySummarySection } from '../types/index.ts';
import {
  DEFAULT_SETTINGS,
  TONE_OPTIONS,
  VOICE_PERSONAS,
  ACCENT_COLORS,
  AccentColorOption,
  resolveEffectiveAccent,
  MARIA_PLUGINS,
} from '../constants.ts';
import { speechService, SpeechState } from '../lib/speechService.ts';
import {
  userMemoryService,
  buildStructuredMemorySummary,
  formatRelativeMemoryTime,
} from '../lib/userMemoryService.ts';
import {
  updateUserProfile,
  getConversationMessages,
  deleteMessage,
} from '../lib/firestoreService.ts';
import { LibraryItem } from '../lib/libraryStore.ts';
import {
  StoredMediaEntry,
  listStoredMediaUploads,
  deleteStoredMediaKeys,
  storeOriginalMediaBlob,
  resolveOriginalBlob,
  getMediaType,
  formatBytes,
} from '../lib/mediaUtils.ts';
import { MediaLightboxModal, LightboxMedia } from './MediaLightboxModal.tsx';
import { authFetch } from '../lib/security.ts';

interface SettingsDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  onClearHistoryRequest: () => void;
  settings?: UserSettings;
  onUpdateSettings?: (patch: Partial<UserSettings>) => void;
  onOpenPlusModal?: () => void;
  onOpenPluginsDirectory?: () => void;
  conversations?: Conversation[];
  messages?: Message[];
  libraryItems?: LibraryItem[];
  onDeleteLibraryItem?: (itemId: string) => Promise<void> | void;
  onSendStorageItemsToChat?: (payload: {
    mediaItems: Array<{
      name: string;
      mediaType: 'image' | 'video' | 'document';
      mimeType: string;
      sizeBytes: number;
      previewUrl: string;
      localKeys: string[];
      noteText?: string;
    }>;
    memoryTexts: string[];
  }) => Promise<void> | void;
  onOpenCookiePreferences?: () => void;
}

type TabType =
  | 'general'
  | 'ai'
  | 'memory'
  | 'connectors'
  | 'security'
  | 'notifications'
  | 'voice'
  | 'privacy'
  | 'storage'
  | 'account'
  | 'about';

interface SettingSearchItem {
  id: string;
  title: string;
  description: string;
  tab: TabType;
  tabLabel: string;
  keywords: string;
}

const getSearchIndex = (isEn: boolean): SettingSearchItem[] => [
  { id: 'nickname', title: isEn ? 'User Display Name' : 'Nama Panggilan Pengguna', description: isEn ? 'Your personal greeting name' : 'Nama sapaan pribadi Anda', tab: 'general', tabLabel: 'General', keywords: 'nama name nickname user profil' },
  { id: 'appearance', title: isEn ? 'Theme Mode (System / Dark / Light)' : 'Mode Tampilan (Sistem / Gelap / Terang)', description: isEn ? 'Set interface theme preference' : 'Pilih tema antarmuka Maria AI', tab: 'general', tabLabel: 'General', keywords: 'theme dark light system oled mode gelap terang' },
  { id: 'accent', title: isEn ? 'Accent Color' : 'Warna Aksen', description: isEn ? 'Choose highlight accent color (Free & PLUS)' : 'Pilih warna aksen gratis & eksklusif Maria PLUS', tab: 'general', tabLabel: 'General', keywords: 'warna accent color biru cyan teal emerald indigo violet amber orange rose aurora gold prism jade platinum premium plus berbayar eksklusif' },
  { id: 'language', title: isEn ? 'Interface Language' : 'Bahasa Antarmuka', description: isEn ? 'Indonesian or English (US)' : 'Bahasa Indonesia atau English', tab: 'general', tabLabel: 'General', keywords: 'language bahasa interface indonesia english' },
  { id: 'fast-answers', title: isEn ? 'Fast Answers' : 'Jawaban Cepat', description: isEn ? 'Concise low-latency responses' : 'Prioritaskan jawaban lebih ringkas', tab: 'general', tabLabel: 'General', keywords: 'fast answers cepat' },
  { id: 'web-search', title: isEn ? 'Automatic Web Search' : 'Pencarian Web Otomatis', description: isEn ? 'Enable live Google Search by default' : 'Aktifkan penelusuran Google otomatis', tab: 'general', tabLabel: 'General', keywords: 'web search pencarian google' },
  { id: 'homepage-suggestions', title: isEn ? 'Home Topic Suggestions' : 'Saran Topik Beranda', description: isEn ? 'Starter prompts on empty chat screen' : 'Kartu ide cepat di halaman awal', tab: 'general', tabLabel: 'General', keywords: 'saran homepage suggestions beranda' },
  { id: 'tone', title: isEn ? 'Response Style' : 'Gaya Respon', description: isEn ? 'Professional, Warm, Creative, Technical, Minimalist' : 'Profesional, Ramah, Kreatif, Teknis, Minimalis', tab: 'ai', tabLabel: 'AI Behavior', keywords: 'tone gaya respon persona' },
  { id: 'language-style', title: isEn ? 'Language Style' : 'Gaya Bahasa & Sapaan', description: isEn ? 'Formal, Casual, Slang, Poetic, Technical' : 'Baku, Santai, Gaul, Puitis, Teknis', tab: 'ai', tabLabel: 'AI Behavior', keywords: 'gaya bahasa baku santai gaul puitis teknis' },
  { id: 'traits', title: isEn ? 'Personality Traits' : 'Sifat Kepribadian Respon', description: isEn ? 'Warmth, Enthusiasm, Structured formatting' : 'Kehangatan, Antusiasme, Terstruktur', tab: 'ai', tabLabel: 'AI Behavior', keywords: 'traits kepribadian warmth enthusiasm structured' },
  { id: 'custom-prompt', title: isEn ? 'Custom Instructions' : 'Instruksi Kustom (Custom Prompt)', description: isEn ? 'Custom rules & personality prompt' : 'Aturan dan kepribadian khusus Maria', tab: 'ai', tabLabel: 'AI Behavior', keywords: 'custom prompt instruksi khusus' },
  { id: 'enter-send', title: isEn ? 'Enter to Send' : 'Tekan Enter untuk Mengirim', description: isEn ? 'Shift + Enter for new line' : 'Shift + Enter untuk baris baru', tab: 'ai', tabLabel: 'AI Behavior', keywords: 'enter send kirim chat' },
  { id: 'memory-auto', title: isEn ? 'Automatic Context Memory' : 'Memori Konteks Otomatis', description: isEn ? 'Remember preferences across chats' : 'Ingat preferensi lintas percakapan', tab: 'memory', tabLabel: 'Memory', keywords: 'memory memori otomatis konteks' },
  { id: 'memory-notes', title: isEn ? 'Saved Personal Memories' : 'Catatan Memori Personal', description: isEn ? 'Add, inspect, or remove saved facts' : 'Kelola fakta dan catatan pribadi tersimpan', tab: 'memory', tabLabel: 'Memory', keywords: 'memory notes fakta catatan ringkasan' },
  { id: 'plugins', title: isEn ? 'Plugins & Connectors (Coming soon)' : 'Plugins & Konektor (Coming soon)', description: isEn ? 'AI engine connections & upcoming external connectors' : 'Koneksi mesin AI & konektor eksternal (segera hadir)', tab: 'connectors', tabLabel: 'Connectors', keywords: 'plugins konektor integrations coming soon' },
  { id: 'cyber-shield', title: isEn ? 'Adaptive Cyber Shield (Self-Learning)' : 'Perisai Siber Adaptif (Belajar Otomatis)', description: isEn ? 'Live threat defense, auto-learned attack rules & quarantine' : 'Pertahanan serangan siber yang belajar & memperbarui aturan otomatis', tab: 'security', tabLabel: 'Security', keywords: 'cyber attack shield defense firewall belajar otomatis blokir' },
  { id: 'safety', title: isEn ? 'DLP & Content Safety' : 'Keamanan Konten & DLP Shield', description: isEn ? 'Mask credentials & reduce sensitive content' : 'Samarkan token sensitif & saring konten', tab: 'security', tabLabel: 'Security', keywords: 'dlp safety filter sensitif security' },
  { id: 'security-pin', title: isEn ? '2FA Security PIN & Session Lock' : 'PIN Keamanan 2FA & Kunci Sesi', description: isEn ? '6-digit PIN for destructive actions' : 'PIN 6-digit untuk tindakan sensitif', tab: 'security', tabLabel: 'Security', keywords: 'pin 2fa password lock keamanan' },
  { id: 'notifications', title: isEn ? 'Notification Preferences' : 'Preferensi Notifikasi', description: isEn ? 'Status, reminders, sound & in-app alerts' : 'Status chat, pengingat, suara & notifikasi', tab: 'notifications', tabLabel: 'Notifications', keywords: 'notifications notifikasi pengingat sound' },
  { id: 'voice-auto', title: isEn ? 'Voice Responses (TTS)' : 'Respon Suara Otomatis (TTS)', description: isEn ? 'Persona, vocal timbre, speed & voice language' : 'Persona suara, timbre, kecepatan & bahasa dikte', tab: 'voice', tabLabel: 'Voice', keywords: 'tts suara voice persona speed timbre' },
  { id: 'voice-dict', title: isEn ? 'Pronunciation Dictionary' : 'Kamus Pengucapan', description: isEn ? 'Custom pronunciation for acronyms/terms' : 'Atur pelafalan istilah khusus', tab: 'voice', tabLabel: 'Voice', keywords: 'dictionary kamus pengucapan' },
  { id: 'temp-chat', title: isEn ? 'Temporary Chat & History' : 'Riwayat & Obrolan Sementara', description: isEn ? 'Control saving or ephemeral chat mode' : 'Kontrol penyimpanan riwayat & mode sementara', tab: 'privacy', tabLabel: 'Data & Privacy', keywords: 'temporary chat sementara history riwayat' },
  { id: 'storage-export', title: isEn ? 'Storage Cache & Export JSON' : 'Cache Penyimpanan & Ekspor JSON', description: isEn ? 'Clear local cache or download data backup' : 'Bersihkan cache lokal atau ekspor backup JSON', tab: 'privacy', tabLabel: 'Data & Privacy', keywords: 'cache export json delete hapus' },
  { id: 'cookie-prefs', title: isEn ? 'Cookie & Privacy Choices' : 'Preferensi Cookie & Privasi', description: isEn ? 'Accept, reject, or customize optional cookie categories' : 'Terima, tolak, atau atur kategori cookie opsional', tab: 'privacy', tabLabel: 'Data & Privacy', keywords: 'cookie cookies policy privasi preferensi pilihan' },
  { id: 'storage-files', title: isEn ? 'Memory Files & Documents (PDF, DOC)' : 'File Memory & Dokumen (PDF, DOC, dll)', description: isEn ? 'Inspect, download, upload, or delete memory & document files' : 'Kelola file dokumen (PDF, DOC, TXT) dan file memori tersimpan', tab: 'storage', tabLabel: 'Storage', keywords: 'storage memory file dokumen pdf doc docx xls ppt txt csv json backup impor ekspor penyimpanan' },
  { id: 'storage-media', title: isEn ? 'Uploaded Images & Videos Storage' : 'Data Upload Image & Video', description: isEn ? 'Browse, preview, download, or free space from uploaded media' : 'Kelola berkas gambar dan video yang pernah diunggah', tab: 'storage', tabLabel: 'Storage', keywords: 'storage upload image video foto media cache indexeddb penyimpanan' },
  { id: 'account', title: isEn ? 'Account, Usage & Maria PLUS' : 'Akun, Kuota & Maria PLUS', description: isEn ? 'Profile, model routing, and subscription' : 'Profil Google, status model, dan langganan', tab: 'account', tabLabel: 'Account', keywords: 'account akun usage kuota plus upgrade google' },
  { id: 'about', title: isEn ? 'About & Legal Policies' : 'Tentang & Kebijakan', description: isEn ? 'App info, help center, terms & privacy' : 'Info aplikasi, bantuan, ketentuan & privasi', tab: 'about', tabLabel: 'About', keywords: 'about help terms privacy cookies' },
];

const EN_TONE_MAP: Record<string, { label: string; description: string }> = {
  Professional: { label: 'Professional & Formal', description: 'Neat, polite, and structured language for work.' },
  Warm: { label: 'Warm & Friendly', description: 'Empathetic, approachable, and reassuring.' },
  Creative: { label: 'Creative & Energetic', description: 'Fresh ideas, unique analogies, and expressive.' },
  Technical: { label: 'Technical & Precise', description: 'Logical, scientific, focused on code and data.' },
  Minimalist: { label: 'Minimalist & Concise', description: 'Short answers, straight to the point.' },
};

const EN_PERSONA_MAP: Record<string, { label: string; sampleText: string }> = {
  wanita: { label: 'Maria (Adult Female)', sampleText: "Hello, I'm Maria. It's wonderful to assist you today." },
  pria: { label: 'Mario (Adult Male)', sampleText: "Hello, I'm Mario. Ready to help with your analysis and tasks." },
  'remaja-perempuan': { label: 'Maya (Teen Female)', sampleText: "Hey! I'm Maya. Let's explore something fun together today!" },
  'remaja-laki': { label: 'Max (Teen Male)', sampleText: "Hi! I'm Max. What interesting topic should we dive into?" },
  'anak-perempuan': { label: 'Mia (Young Girl)', sampleText: "Hi there! I'm Mia, let's learn and share stories together!" },
  'anak-laki': { label: 'Milo (Young Boy)', sampleText: "Hello! I'm Milo! I have lots of fun questions to explore!" },
};

const EN_PLUGIN_MAP: Record<string, { name: string; category: string; description: string }> = {
  'google-search': { name: 'Google Search Grounding', category: 'Search', description: 'Live web browsing & latest news facts directly from Google.' },
  'google-maps': { name: 'Google Maps Explorer', category: 'Maps', description: 'Place search, travel routes, and nearby recommendations.' },
  'image-studio': { name: 'AI Image Studio', category: 'Visuals', description: 'Image generation and editing powered by Nano Banana & Flux.' },
  'science-scout': { name: 'Science Scout (PubMed / UniProt / PDB)', category: 'Research', description: 'Access biomedical journals, proteins & 3D structures.' },
  'voice-engine': { name: 'Gemini AI Voice Engine', category: 'Audio & TTS', description: 'Natural voice synthesis with 6 personas & dictation.' },
  'canvas-code': { name: 'Canvas Code & App Launcher', category: 'Productivity', description: 'Interactive code editor and app launcher.' },
};

const LANGUAGE_STYLE_OPTIONS = [
  { value: 'Baku', labelEn: 'Formal' },
  { value: 'Santai', labelEn: 'Casual' },
  { value: 'Gaul', labelEn: 'Slang' },
  { value: 'Puitis', labelEn: 'Poetic' },
  { value: 'Teknis', labelEn: 'Technical' },
] as const;

const VOICE_TIMBRES = [
  { id: 'Aoede', labelId: 'Aoede (Wanita • Elegan)', labelEn: 'Aoede (Female • Elegant)' },
  { id: 'Kore', labelId: 'Kore (Wanita • Lembut)', labelEn: 'Kore (Female • Soft)' },
  { id: 'Zephyr', labelId: 'Zephyr (Wanita • Ceria)', labelEn: 'Zephyr (Female • Cheerful)' },
  { id: 'Fenrir', labelId: 'Fenrir (Pria • Mantap)', labelEn: 'Fenrir (Male • Firm)' },
  { id: 'Puck', labelId: 'Puck (Pria • Dinamis)', labelEn: 'Puck (Male • Dynamic)' },
  { id: 'Charon', labelId: 'Charon (Pria • Tenang)', labelEn: 'Charon (Male • Calm)' },
] as const;

export const SettingsDashboard: React.FC<SettingsDashboardProps> = React.memo(({
  isOpen,
  onClose,
  onClearHistoryRequest,
  settings: propSettings,
  onUpdateSettings,
  onOpenPlusModal,
  onOpenPluginsDirectory,
  conversations = [],
  messages = [],
  libraryItems = [],
  onDeleteLibraryItem,
  onSendStorageItemsToChat,
  onOpenCookiePreferences,
}) => {
  const { user, signIn, signOut } = useAuth();
  const { theme, isDark, setTheme, toggleTheme } = useTheme();
  const { isEn } = useLanguage();

  const [activeTab, setActiveTab] = useState<TabType>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [speechState, setSpeechState] = useState<SpeechState>(() => speechService.getState());
  const [memories, setMemories] = useState<UserMemory[]>(() => userMemoryService.getMemories());
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<UserMemory['category']>('personal');
  const [memorySubView, setMemorySubView] = useState<'summary' | 'about' | 'notes'>('summary');
  const [showMemoryMenu, setShowMemoryMenu] = useState(false);
  const [isReloadingMemorySummary, setIsReloadingMemorySummary] = useState(false);
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');
  const [editingMemoryCategory, setEditingMemoryCategory] =
    useState<UserMemory['category']>('personal');
  const memoryMenuRef = useRef<HTMLDivElement | null>(null);

  const [dictTerm, setDictTerm] = useState('');
  const [dictPronunciation, setDictPronunciation] = useState('');
  const [showDictEditor, setShowDictEditor] = useState(false);

  const [pinDraft, setPinDraft] = useState('');
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);
  const [showPinEditor, setShowPinEditor] = useState(false);

  const [cyberDefenseStatus, setCyberDefenseStatus] = useState<{
    autoUpdateEnabled: boolean;
    posture: 'normal' | 'elevated' | 'lockdown';
    rateLimitMultiplier: number;
    policyVersion: number;
    totalThreatsBlocked: number;
    totalIncidentsLearned: number;
    activeQuarantines: number;
    learnedRulesCount: number;
    lastEvolvedAt: number | null;
    categoryCounts: Record<string, number>;
    recentLearnedRules: Array<{
      id: string;
      kind: string;
      pattern: string;
      category: string;
      hits: number;
      autoBlock: boolean;
      lastMatchedAt: number;
    }>;
  } | null>(null);
  const [isLoadingCyberStatus, setIsLoadingCyberStatus] = useState(false);

  const fetchCyberDefenseStatus = async () => {
    setIsLoadingCyberStatus(true);
    try {
      const res = await authFetch('/api/security/defense-status');
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          setCyberDefenseStatus(data);
        }
      }
    } catch {
      // Non-fatal UI telemetry fetch
    } finally {
      setIsLoadingCyberStatus(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'security') {
      void fetchCyberDefenseStatus();
    }
  }, [isOpen, activeTab]);

  const [storageRefreshTick, setStorageRefreshTick] = useState(0);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [lockedAccentAttempt, setLockedAccentAttempt] = useState<AccentColorOption | null>(null);

  // Storage Tab State (Overview -> Browser Grid with Pilih item multi-select)
  const [storageViewMode, setStorageViewMode] = useState<'overview' | 'browser'>('overview');
  const [storageBrowserTab, setStorageBrowserTab] = useState<'all' | 'document' | 'image' | 'video' | 'memory'>('all');
  const [storageBrowserSearch, setStorageBrowserSearch] = useState('');
  const [isStorageSelectMode, setIsStorageSelectMode] = useState(false);
  const [selectedStorageIds, setSelectedStorageIds] = useState<Set<string>>(new Set());
  const [showStoragePlusMenu, setShowStoragePlusMenu] = useState(false);
  const [inspectedMemory, setInspectedMemory] = useState<UserMemory | null>(null);
  const [inspectedDocument, setInspectedDocument] = useState<{
    id: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
    sizeLabel: string;
    previewUrl: string;
    sourceLabel: string;
    dateLabel: string;
    localKeys: string[];
    libraryItemId?: string;
    cloudConvId?: string;
    cloudMessageId?: string;
    noteText?: string;
    canDeleteLocal: boolean;
    canDeleteLibrary: boolean;
    canDeleteCloudMsg: boolean;
  } | null>(null);
  const [showDocInlinePreview, setShowDocInlinePreview] = useState(false);
  const [docInlineText, setDocInlineText] = useState<string | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [isSendingToChat, setIsSendingToChat] = useState(false);
  const [localMediaEntries, setLocalMediaEntries] = useState<StoredMediaEntry[]>([]);
  const [isLoadingLocalMedia, setIsLoadingLocalMedia] = useState(false);
  const [cloudScannedMedia, setCloudScannedMedia] = useState<
    Array<{
      id: string;
      name: string;
      mediaType: 'image' | 'video' | 'document';
      mimeType: string;
      sizeBytes: number;
      previewUrl: string;
      convId: string;
      convTitle: string;
      messageId: string;
      dateLabel: string;
    }>
  >([]);
  const [isScanningCloudMedia, setIsScanningCloudMedia] = useState(false);
  const [hasScannedCloudMedia, setHasScannedCloudMedia] = useState(false);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMedia | null>(null);
  const memoryFileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaUploadInputRef = useRef<HTMLInputElement | null>(null);
  const documentUploadInputRef = useRef<HTMLInputElement | null>(null);
  const activeObjectUrlsRef = useRef<string[]>([]);
  const longPressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setStorageViewMode('overview');
      setIsStorageSelectMode(false);
      setSelectedStorageIds(new Set());
      setShowStoragePlusMenu(false);
      setConfirmBatchDelete(false);
      setInspectedMemory(null);
      setInspectedDocument(null);
      setShowDocInlinePreview(false);
      setDocInlineText(null);
      setMemorySubView('summary');
      setShowMemoryMenu(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!showMemoryMenu) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (memoryMenuRef.current && !memoryMenuRef.current.contains(e.target as Node)) {
        setShowMemoryMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [showMemoryMenu]);

  useEffect(() => {
    return userMemoryService.subscribe((updated) => setMemories(updated));
  }, []);

  const [localSettings, setLocalSettings] = useState<UserSettings>(() => {
    try {
      const saved = localStorage.getItem('maria_settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const settings = propSettings || localSettings;
  const [savedSuccess, setSavedSuccess] = useState(false);
  const themeSyncTimeoutRef = useRef<number | null>(null);
  const savedTimeoutRef = useRef<number | null>(null);

  const [bioDraft, setBioDraft] = useState(settings.userBio || '');
  const [prefDraft, setPrefDraft] = useState(settings.responsePreferences || '');

  useEffect(() => {
    setPinDraft(settings.securityPin || '');
    setBioDraft(settings.userBio || '');
    setPrefDraft(settings.responsePreferences || '');
  }, [settings.securityPin, settings.userBio, settings.responsePreferences, isOpen]);

  useEffect(() => {
    return () => {
      if (themeSyncTimeoutRef.current) window.clearTimeout(themeSyncTimeoutRef.current);
      if (savedTimeoutRef.current) window.clearTimeout(savedTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    return speechService.subscribe((state) => {
      setSpeechState(state);
    });
  }, []);

  const effectiveAccent = useMemo(
    () => resolveEffectiveAccent(settings.accentColor, Boolean(settings.isPlus)),
    [settings.accentColor, settings.isPlus]
  );
  const activeAccentHex = effectiveAccent.hex;

  useEffect(() => {
    if (settings.isPlus) {
      setLockedAccentAttempt(null);
    }
  }, [settings.isPlus]);

  const searchResults = useMemo(() => {
    const clean = searchQuery
      .toLowerCase()
      .replace(/[?!.,;:()[\]{}'"]+/g, ' ')
      .trim();
    if (!clean) return [];
    const tokens = clean.split(/\s+/).filter(Boolean);
    return getSearchIndex(isEn).filter((item) => {
      const haystack = `${item.title} ${item.description} ${item.keywords} ${item.tabLabel}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [searchQuery, isEn]);

  const computedMemorySummary = useMemo(() => {
    if (memories.length === 0) {
      return isEn
        ? 'No personal memories saved yet.'
        : 'Belum ada memori personal tersimpan.';
    }
    const highlights = memories.slice(0, 3).map((m) => m.text).join(' • ');
    return isEn
      ? `${memories.length} notes active: ${highlights}`
      : `${memories.length} catatan aktif: ${highlights}`;
  }, [memories, isEn]);

  const revokeLocalObjectUrls = () => {
    for (const url of activeObjectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    activeObjectUrlsRef.current = [];
  };

  useEffect(() => {
    if (!isOpen || activeTab !== 'storage') {
      revokeLocalObjectUrls();
      return;
    }
    let cancelled = false;
    setIsLoadingLocalMedia(true);
    listStoredMediaUploads()
      .then((entries) => {
        if (cancelled) {
          for (const e of entries) {
            if (e.isObjectUrl && e.previewUrl) {
              try {
                URL.revokeObjectURL(e.previewUrl);
              } catch {}
            }
          }
          return;
        }
        revokeLocalObjectUrls();
        activeObjectUrlsRef.current = entries
          .filter((e) => e.isObjectUrl && e.previewUrl)
          .map((e) => e.previewUrl);
        setLocalMediaEntries(entries);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLocalMedia(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, storageRefreshTick]);

  useEffect(() => {
    return () => {
      revokeLocalObjectUrls();
    };
  }, []);

  const storageStats = useMemo(() => {
    void storageRefreshTick;
    if (!isOpen || (activeTab !== 'privacy' && activeTab !== 'storage')) {
      return {
        totalLabel: '0 B',
        settingsLabel: '0 B',
        memoryLabel: '0 B',
        otherLabel: '0 B',
        memoryBytes: 0,
      };
    }
    let totalBytes = 0;
    let settingsBytes = 0;
    let memoryBytes = 0;
    let otherBytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        const val = localStorage.getItem(key) || '';
        const bytes = (key.length + val.length) * 2;
        totalBytes += bytes;
        if (key === 'maria_settings' || key === 'maria_theme') settingsBytes += bytes;
        else if (key === 'maria_user_memories') memoryBytes += bytes;
        else otherBytes += bytes;
      }
    } catch {}
    const formatKB = (b: number) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`);
    return {
      totalLabel: formatKB(totalBytes),
      settingsLabel: formatKB(settingsBytes),
      memoryLabel: formatKB(memoryBytes),
      otherLabel: formatKB(otherBytes),
      memoryBytes,
    };
  }, [storageRefreshTick, isOpen, activeTab, memories.length]);

  interface UnifiedStorageMedia {
    id: string;
    name: string;
    mediaType: 'image' | 'video' | 'document';
    mimeType: string;
    sizeBytes: number;
    sizeLabel: string;
    previewUrl: string;
    sourceLabel: string;
    dateLabel: string;
    localKeys: string[];
    libraryItemId?: string;
    cloudConvId?: string;
    cloudMessageId?: string;
    noteText?: string;
    canDeleteLocal: boolean;
    canDeleteLibrary: boolean;
    canDeleteCloudMsg: boolean;
  }

  const unifiedMediaItems = useMemo<UnifiedStorageMedia[]>(() => {
    if (!isOpen || activeTab !== 'storage') return [];
    const byDedupeKey = new Map<string, UnifiedStorageMedia>();

    const formatTimestamp = (ms?: number) => {
      if (!ms || !Number.isFinite(ms)) return isEn ? 'Local device' : 'Perangkat lokal';
      try {
        return new Date(ms).toLocaleDateString(isEn ? 'en-US' : 'id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
      } catch {
        return isEn ? 'Local device' : 'Perangkat lokal';
      }
    };

    // 1. Local IndexedDB stored high-res uploads, documents (PDF, DOC, TXT, etc.) & library blobs
    for (const entry of localMediaEntries) {
      const sourceLabel =
        entry.source === 'library'
          ? isEn
            ? 'Library Cache'
            : 'Cache Pustaka'
          : entry.source === 'archive'
          ? isEn
            ? 'Archived File'
            : 'Arsip Berkas'
          : isEn
          ? 'Local Upload'
          : 'Upload Lokal';

      byDedupeKey.set(`idb:${entry.id}`, {
        id: `idb:${entry.id}`,
        name: entry.name,
        mediaType: entry.mediaType,
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        sizeLabel: formatBytes(entry.sizeBytes),
        previewUrl: entry.previewUrl,
        sourceLabel,
        dateLabel: formatTimestamp(entry.lastModified),
        localKeys: entry.keys,
        canDeleteLocal: true,
        canDeleteLibrary: false,
        canDeleteCloudMsg: false,
      });
    }

    const findMatchingLocal = (candidates: string[], name?: string): UnifiedStorageMedia | undefined => {
      for (const item of byDedupeKey.values()) {
        if (candidates.some((c) => c && item.localKeys.includes(c))) return item;
        if (name && item.name === name) return item;
      }
      return undefined;
    };

    // 2. Saved Library Images & Saved Documents (synced with Firestore / localStorage)
    for (const lib of libraryItems) {
      if (lib.kind === 'image') {
        const existing = findMatchingLocal(
          [lib.imageMediaKey || '', lib.sourceMessageId || '', lib.id],
          lib.title
        );
        if (existing) {
          existing.libraryItemId = lib.id;
          existing.canDeleteLibrary = true;
          existing.name = lib.title || existing.name;
          existing.dateLabel = lib.date || existing.dateLabel;
          existing.sourceLabel = isEn ? 'Saved in Library' : 'Pustaka & Lokal';
          if (!existing.previewUrl && lib.previewUrl) existing.previewUrl = lib.previewUrl;
        } else {
          const preview = lib.previewUrl || '';
          const estBytes = preview.startsWith('data:') ? Math.round((preview.length * 3) / 4) : 0;
          byDedupeKey.set(`lib:${lib.id}`, {
            id: `lib:${lib.id}`,
            name: lib.title || (isEn ? 'Saved Image' : 'Gambar Pustaka'),
            mediaType: 'image',
            mimeType: 'image/jpeg',
            sizeBytes: estBytes,
            sizeLabel: lib.size || (estBytes > 0 ? formatBytes(estBytes) : 'Cloud'),
            previewUrl: preview,
            sourceLabel: isEn ? 'Maria Library' : 'Pustaka Maria',
            dateLabel: lib.date || '-',
            localKeys: [],
            libraryItemId: lib.id,
            canDeleteLocal: false,
            canDeleteLibrary: true,
            canDeleteCloudMsg: false,
          });
        }
      } else if (lib.category === 'documents') {
        const existing = findMatchingLocal(
          [lib.imageMediaKey || '', lib.sourceMessageId || '', lib.id],
          lib.title
        );
        if (existing) {
          existing.libraryItemId = lib.id;
          existing.canDeleteLibrary = true;
          continue;
        }
        const rawNote = lib.snippet || '';
        const estBytes = new Blob([rawNote]).size;
        const safeFileName = /\.(pdf|docx?|txt|md|json|csv|xlsx?|pptx?)$/i.test(lib.title)
          ? lib.title
          : `${lib.title || 'Dokumen'}.txt`;
        byDedupeKey.set(`libdoc:${lib.id}`, {
          id: `libdoc:${lib.id}`,
          name: safeFileName,
          mediaType: 'document',
          mimeType: 'text/plain',
          sizeBytes: estBytes,
          sizeLabel: lib.size || formatBytes(estBytes),
          previewUrl: lib.previewUrl || '',
          sourceLabel: isEn ? 'Library Document' : 'Dokumen Pustaka',
          dateLabel: lib.date || '-',
          localKeys: [],
          libraryItemId: lib.id,
          noteText: rawNote,
          canDeleteLocal: false,
          canDeleteLibrary: true,
          canDeleteCloudMsg: false,
        });
      }
    }

    // 3. Active conversation messages attachments + generated/uploaded imageUri/videoUri
    for (const msg of messages) {
      if (Array.isArray(msg.attachments)) {
        for (const att of msg.attachments) {
          if (att.type !== 'image' && att.type !== 'video' && att.type !== 'file') continue;
          const mappedType: 'image' | 'video' | 'document' =
            att.type === 'file' ? 'document' : att.type;
          const existing = findMatchingLocal([att.id, att.name], att.name);
          if (existing) {
            if (!existing.previewUrl && (att.originalUrl || att.previewUrl)) {
              existing.previewUrl = att.originalUrl || att.previewUrl;
            }
            if (existing.sizeBytes === 0 && att.size) {
              existing.sizeBytes = att.size;
              existing.sizeLabel = formatBytes(att.size);
            }
            continue;
          }
          const fallbackMime =
            mappedType === 'video'
              ? 'video/mp4'
              : mappedType === 'image'
              ? 'image/jpeg'
              : att.name?.toLowerCase().endsWith('.pdf')
              ? 'application/pdf'
              : 'application/octet-stream';
          const mimeType = att.mimeType || fallbackMime;
          const preview =
            att.originalUrl ||
            att.previewUrl ||
            (att.base64Data ? `data:${mimeType};base64,${att.base64Data}` : '');
          const sizeBytes = att.size || (preview.startsWith('data:') ? Math.round((preview.length * 3) / 4) : 0);
          byDedupeKey.set(`msg_att:${msg.id}:${att.id}`, {
            id: `msg_att:${msg.id}:${att.id}`,
            name:
              att.name ||
              (mappedType === 'video'
                ? 'Video Chat'
                : mappedType === 'document'
                ? 'Dokumen Chat'
                : 'Gambar Chat'),
            mediaType: mappedType,
            mimeType,
            sizeBytes,
            sizeLabel: sizeBytes > 0 ? formatBytes(sizeBytes) : '-',
            previewUrl: preview,
            sourceLabel: isEn ? 'Active Chat' : 'Chat Aktif',
            dateLabel: isEn ? 'Current session' : 'Sesi aktif',
            localKeys: [],
            cloudConvId: msg.conversationId || undefined,
            cloudMessageId: msg.id,
            canDeleteLocal: false,
            canDeleteLibrary: false,
            canDeleteCloudMsg: Boolean(user?.uid && msg.conversationId && !msg.id.startsWith('usr_') && !msg.id.startsWith('ai_')),
          });
        }
      }
      if (msg.imageUri) {
        const key = `msg_img:${msg.id}`;
        if (!byDedupeKey.has(key)) {
          const est = msg.imageUri.startsWith('data:') ? Math.round((msg.imageUri.length * 3) / 4) : 0;
          byDedupeKey.set(key, {
            id: key,
            name: (msg.content || '').slice(0, 42).trim() || (isEn ? 'Chat Image' : 'Gambar Chat'),
            mediaType: 'image',
            mimeType: 'image/png',
            sizeBytes: est,
            sizeLabel: est > 0 ? formatBytes(est) : 'URL',
            previewUrl: msg.imageUri,
            sourceLabel: isEn ? 'Active Chat' : 'Chat Aktif',
            dateLabel: isEn ? 'Current session' : 'Sesi aktif',
            localKeys: [],
            cloudConvId: msg.conversationId || undefined,
            cloudMessageId: msg.id,
            canDeleteLocal: false,
            canDeleteLibrary: false,
            canDeleteCloudMsg: Boolean(user?.uid && msg.conversationId && !msg.id.startsWith('ai_')),
          });
        }
      }
      if (msg.videoUri) {
        const key = `msg_vid:${msg.id}`;
        if (!byDedupeKey.has(key)) {
          byDedupeKey.set(key, {
            id: key,
            name: (msg.content || '').slice(0, 42).trim() || (isEn ? 'Chat Video' : 'Video Chat'),
            mediaType: 'video',
            mimeType: 'video/mp4',
            sizeBytes: 0,
            sizeLabel: 'Video',
            previewUrl: msg.videoUri,
            sourceLabel: isEn ? 'Active Chat' : 'Chat Aktif',
            dateLabel: isEn ? 'Current session' : 'Sesi aktif',
            localKeys: [],
            cloudConvId: msg.conversationId || undefined,
            cloudMessageId: msg.id,
            canDeleteLocal: false,
            canDeleteLibrary: false,
            canDeleteCloudMsg: Boolean(user?.uid && msg.conversationId),
          });
        }
      }
    }

    // 4. Scanned Cloud Firestore chat media & documents
    for (const cm of cloudScannedMedia) {
      const existing = findMatchingLocal([cm.id], cm.name);
      if (existing) {
        if (!existing.cloudConvId) {
          existing.cloudConvId = cm.convId;
          existing.cloudMessageId = cm.messageId;
          existing.canDeleteCloudMsg = true;
        }
        continue;
      }
      const dedupeMsgId = `msg_att:${cm.messageId}:${cm.id}`;
      if (byDedupeKey.has(dedupeMsgId) || byDedupeKey.has(`cloud:${cm.messageId}:${cm.id}`)) continue;
      byDedupeKey.set(`cloud:${cm.messageId}:${cm.id}`, {
        id: `cloud:${cm.messageId}:${cm.id}`,
        name: cm.name,
        mediaType: cm.mediaType,
        mimeType: cm.mimeType,
        sizeBytes: cm.sizeBytes,
        sizeLabel: cm.sizeBytes > 0 ? formatBytes(cm.sizeBytes) : 'Cloud',
        previewUrl: cm.previewUrl,
        sourceLabel: cm.convTitle ? `Cloud · ${cm.convTitle.slice(0, 22)}` : 'Cloud Chat',
        dateLabel: cm.dateLabel,
        localKeys: [],
        cloudConvId: cm.convId,
        cloudMessageId: cm.messageId,
        canDeleteLocal: false,
        canDeleteLibrary: false,
        canDeleteCloudMsg: Boolean(user?.uid),
      });
    }

    return Array.from(byDedupeKey.values());
  }, [isOpen, activeTab, localMediaEntries, libraryItems, messages, cloudScannedMedia, isEn, user?.uid]);

  const storageMediaTotals = useMemo(() => {
    let imageCount = 0;
    let videoCount = 0;
    let documentCount = 0;
    let imageBytes = 0;
    let videoBytes = 0;
    let documentBytes = 0;
    let localBytes = 0;
    let totalMediaBytes = 0;
    for (const item of unifiedMediaItems) {
      if (item.mediaType === 'image') {
        imageCount++;
        imageBytes += item.sizeBytes;
      } else if (item.mediaType === 'video') {
        videoCount++;
        videoBytes += item.sizeBytes;
      } else {
        documentCount++;
        documentBytes += item.sizeBytes;
      }
      totalMediaBytes += item.sizeBytes;
      if (item.canDeleteLocal) localBytes += item.sizeBytes;
    }
    return {
      imageCount,
      videoCount,
      documentCount,
      imageBytes,
      videoBytes,
      documentBytes,
      localBytes,
      totalMediaBytes,
      localMediaCount: localMediaEntries.length,
    };
  }, [unifiedMediaItems, localMediaEntries.length]);

  if (!isOpen) return null;

  const triggerSavedIndicator = () => {
    setSavedSuccess(true);
    if (savedTimeoutRef.current) window.clearTimeout(savedTimeoutRef.current);
    savedTimeoutRef.current = window.setTimeout(() => setSavedSuccess(false), 1800);
  };

  const handleUpdate = <K extends keyof UserSettings>(
    keyOrPatch: K | Partial<UserSettings>,
    value?: UserSettings[K]
  ) => {
    const patch =
      typeof keyOrPatch === 'string'
        ? ({ [keyOrPatch]: value } as Partial<UserSettings>)
        : keyOrPatch;

    if ('speechDictionary' in patch && Array.isArray(patch.speechDictionary)) {
      speechService.setDictionary(patch.speechDictionary);
    }

    if (onUpdateSettings) {
      onUpdateSettings(patch);
    } else {
      setLocalSettings((prev) => {
        const updated = { ...prev, ...patch };
        if ('voiceEnabled' in patch) {
          updated.voiceResponses = Boolean(patch.voiceEnabled);
        }
        try {
          localStorage.setItem('maria_settings', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }

    triggerSavedIndicator();
    if (activeTab === 'privacy') {
      setStorageRefreshTick((t) => t + 1);
    }
  };

  const handleSelectTheme = (nextTheme: 'system' | 'dark' | 'light') => {
    setTheme(nextTheme);
    triggerSavedIndicator();
    if (user?.uid) {
      if (themeSyncTimeoutRef.current) window.clearTimeout(themeSyncTimeoutRef.current);
      themeSyncTimeoutRef.current = window.setTimeout(() => {
        updateUserProfile(user.uid, { theme: nextTheme }).catch(() => {});
      }, 450);
    }
  };

  const handleToggleTheme = () => {
    const resolvedTheme = toggleTheme();
    triggerSavedIndicator();
    if (user?.uid) {
      if (themeSyncTimeoutRef.current) window.clearTimeout(themeSyncTimeoutRef.current);
      themeSyncTimeoutRef.current = window.setTimeout(() => {
        updateUserProfile(user.uid, { theme: resolvedTheme }).catch(() => {});
      }, 450);
    }
  };

  const handleTogglePlugin = (pluginId: string) => {
    const current = settings.enabledPlugins || MARIA_PLUGINS.map((p) => p.id);
    const exists = current.includes(pluginId);
    const next = exists ? current.filter((id) => id !== pluginId) : [...current, pluginId];
    handleUpdate('enabledPlugins', next);
  };

  const handleAddDictionaryEntry = () => {
    const term = dictTerm.trim();
    if (!term) return;
    const entry = {
      id: `dict_${Date.now()}`,
      term,
      pronunciation: dictPronunciation.trim() || term,
    };
    const next = [...(settings.speechDictionary || []), entry];
    handleUpdate('speechDictionary', next);
    setDictTerm('');
    setDictPronunciation('');
  };

  const handleRemoveDictionaryEntry = (id: string) => {
    const next = (settings.speechDictionary || []).filter((d) => d.id !== id);
    handleUpdate('speechDictionary', next);
  };

  const handleSavePin = () => {
    const clean = pinDraft.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setPinFeedback(isEn ? 'PIN must be 6 digits.' : 'PIN harus tepat 6 digit.');
      return;
    }
    handleUpdate({
      securityPin: clean,
      twoFactorEnabled: true,
      lastSecurityCheck: new Date().toISOString(),
    });
    setPinFeedback(isEn ? '6-digit PIN saved.' : 'PIN 6-digit tersimpan.');
    setTimeout(() => setPinFeedback(null), 2600);
  };

  const handleClearCache = () => {
    try {
      const keepKeys = new Set([
        'maria_settings',
        'maria_theme',
        'maria_user_memories',
        'maria_library_items',
        'maria_moved_chat_image_ids',
      ]);
      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && !keepKeys.has(k)) keysToDelete.push(k);
      }
      keysToDelete.forEach((k) => localStorage.removeItem(k));
      speechService.setDictionary(settings.speechDictionary || []);
      setStorageRefreshTick((t) => t + 1);
      setCacheNotice(
        isEn
          ? `Cleared ${keysToDelete.length} temp cache keys.`
          : `${keysToDelete.length} cache sementara dibersihkan.`
      );
      setTimeout(() => setCacheNotice(null), 3000);
    } catch {
      setCacheNotice(isEn ? 'Failed to clear cache.' : 'Gagal membersihkan cache.');
    }
  };

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Maria AI',
      account: user
        ? { uid: user.uid, displayName: user.displayName, email: user.email }
        : { type: 'guest' },
      settings: {
        ...settings,
        securityPin: settings.securityPin ? '[PROTECTED]' : '',
      },
      memories,
      conversationsCount: conversations.length,
      conversations: conversations.map((c) => ({ id: c.id, title: c.title, mode: c.mode })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maria-ai-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const showStorageToast = (msg: string) => {
    setStorageNotice(msg);
    window.setTimeout(() => {
      setStorageNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleExportMemoryFile = () => {
    const payload = {
      app: 'Maria AI',
      type: 'maria_memory_file',
      exportedAt: new Date().toISOString(),
      summary: settings.memorySummary || computedMemorySummary,
      count: memories.length,
      memories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maria-memory-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showStorageToast(
      isEn
        ? `Exported ${memories.length} memory records.`
        : `File memory (${memories.length} catatan) berhasil diekspor.`
    );
  };

  const handleImportMemoryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      let importedCount = 0;
      const validCats = new Set<UserMemory['category']>([
        'personal',
        'preferences',
        'work',
        'goals',
        'other',
      ]);

      if (file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.memories)
          ? parsed.memories
          : [];
        for (const item of list) {
          if (typeof item === 'string' && item.trim()) {
            if (userMemoryService.addMemory(item.trim(), 'personal', 'manual')) importedCount++;
          } else if (item && typeof item.text === 'string' && item.text.trim()) {
            const cat = validCats.has(item.category) ? item.category : 'personal';
            if (userMemoryService.addMemory(item.text.trim(), cat, item.source === 'auto' ? 'auto' : 'manual')) {
              importedCount++;
            }
          }
        }
        if (typeof parsed?.summary === 'string' && parsed.summary.trim()) {
          handleUpdate('memorySummary', parsed.summary.trim());
        }
      } else {
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.replace(/^[-*•]\s*/, '').trim())
          .filter((l) => l.length > 2);
        for (const line of lines) {
          if (userMemoryService.addMemory(line, 'personal', 'manual')) importedCount++;
        }
      }

      setStorageRefreshTick((t) => t + 1);
      showStorageToast(
        importedCount > 0
          ? isEn
            ? `Imported ${importedCount} memory entries from "${file.name}".`
            : `${importedCount} catatan memori dimuat dari "${file.name}".`
          : isEn
          ? 'No new unique memories found in file.'
          : 'Tidak ada catatan memori baru di dalam berkas tersebut.'
      );
    } catch {
      showStorageToast(
        isEn ? 'Invalid memory file format.' : 'Format file memory tidak valid.'
      );
    }
  };

  const handleScanCloudMedia = async () => {
    if (!user?.uid || isScanningCloudMedia || conversations.length === 0) return;
    setIsScanningCloudMedia(true);
    try {
      const targetConvs = conversations.slice(0, 10);
      const collected: typeof cloudScannedMedia = [];

      for (const conv of targetConvs) {
        const msgs = await getConversationMessages(conv.id, 40).catch(() => []);
        for (const m of msgs) {
          const tsMs =
            m.createdAt?.seconds
              ? m.createdAt.seconds * 1000
              : m.createdAt instanceof Date
              ? m.createdAt.getTime()
              : Date.now();
          const dateLabel = new Date(tsMs).toLocaleDateString(isEn ? 'en-US' : 'id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          });

          if (Array.isArray(m.attachments)) {
            for (const att of m.attachments) {
              if (att.type !== 'image' && att.type !== 'video' && att.type !== 'file') continue;
              const mappedType: 'image' | 'video' | 'document' =
                att.type === 'file' ? 'document' : att.type;
              const fallbackMime =
                mappedType === 'video'
                  ? 'video/mp4'
                  : mappedType === 'image'
                  ? 'image/jpeg'
                  : att.name?.toLowerCase().endsWith('.pdf')
                  ? 'application/pdf'
                  : 'application/octet-stream';
              collected.push({
                id: att.id || m.id,
                name:
                  att.name ||
                  (mappedType === 'video'
                    ? 'Video Cloud'
                    : mappedType === 'document'
                    ? 'Dokumen Cloud'
                    : 'Gambar Cloud'),
                mediaType: mappedType,
                mimeType: att.mimeType || fallbackMime,
                sizeBytes: typeof att.size === 'number' ? att.size : 0,
                previewUrl: att.previewUrl || att.originalUrl || '',
                convId: conv.id,
                convTitle: conv.title,
                messageId: m.id,
                dateLabel,
              });
            }
          }
          if (m.imageUri) {
            collected.push({
              id: `img_${m.id}`,
              name: (m.content || '').slice(0, 42).trim() || (isEn ? 'AI Chat Image' : 'Gambar Chat AI'),
              mediaType: 'image',
              mimeType: 'image/png',
              sizeBytes: m.imageUri.startsWith('data:') ? Math.round((m.imageUri.length * 3) / 4) : 0,
              previewUrl: m.imageUri,
              convId: conv.id,
              convTitle: conv.title,
              messageId: m.id,
              dateLabel,
            });
          }
        }
      }

      setCloudScannedMedia(collected);
      setHasScannedCloudMedia(true);
      showStorageToast(
        isEn
          ? `Scanned ${targetConvs.length} chats: found ${collected.length} cloud file(s).`
          : `Memindai ${targetConvs.length} obrolan: ditemukan ${collected.length} file/media cloud.`
      );
    } finally {
      setIsScanningCloudMedia(false);
    }
  };

  const handleUploadMediaToStorage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    let saved = 0;
    for (const file of files) {
      const mType = getMediaType(file);
      if (mType === 'audio') continue;
      const prefix = mType === 'file' ? 'doc' : 'st';
      const key = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await storeOriginalMediaBlob(key, file);
      saved++;
    }
    setShowStoragePlusMenu(false);
    setStorageRefreshTick((t) => t + 1);
    if (saved > 0) {
      showStorageToast(
        isEn
          ? `Added ${saved} file(s) to Storage.`
          : `${saved} file ditambahkan ke Storage.`
      );
    }
  };

  const handleUploadDocumentsToStorage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    let saved = 0;
    for (const file of files) {
      const key = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await storeOriginalMediaBlob(key, file);
      saved++;
    }
    setShowStoragePlusMenu(false);
    setStorageRefreshTick((t) => t + 1);
    if (saved > 0) {
      showStorageToast(
        isEn
          ? `Added ${saved} document(s) to Storage.`
          : `${saved} dokumen ditambahkan ke Storage.`
      );
    }
  };

  const toggleStorageSelection = (itemKey: string) => {
    setSelectedStorageIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
    setConfirmBatchDelete(false);
  };

  const exitStorageSelectMode = () => {
    setIsStorageSelectMode(false);
    setSelectedStorageIds(new Set());
    setConfirmBatchDelete(false);
  };

  const triggerDownloadSingleItem = (item: {
    name: string;
    previewUrl: string;
    noteText?: string;
  }) => {
    if (item.previewUrl) {
      const a = document.createElement('a');
      a.href = item.previewUrl;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }
    if (item.noteText) {
      const blob = new Blob([item.noteText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name || 'dokumen-maria.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return true;
    }
    return false;
  };

  const handleBatchDownloadSelected = () => {
    const selectedMemories: UserMemory[] = [];
    let downloadedCount = 0;

    for (const id of selectedStorageIds) {
      if (id.startsWith('mem:')) {
        const mem = memories.find((m) => `mem:${m.id}` === id);
        if (mem) selectedMemories.push(mem);
      } else {
        const media = unifiedMediaItems.find((m) => m.id === id);
        if (media && triggerDownloadSingleItem(media)) {
          downloadedCount++;
        }
      }
    }

    if (selectedMemories.length > 0) {
      const payload = {
        app: 'Maria AI',
        type: 'maria_memory_file',
        exportedAt: new Date().toISOString(),
        count: selectedMemories.length,
        memories: selectedMemories,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maria-memory-selected-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      downloadedCount++;
    }

    showStorageToast(
      isEn
        ? `Downloaded ${downloadedCount} selected item(s).`
        : `${downloadedCount} unduhan disiapkan.`
    );
    exitStorageSelectMode();
  };

  const handleBatchDeleteSelected = async () => {
    let deletedCount = 0;
    const localKeysToDelete: string[] = [];

    for (const id of selectedStorageIds) {
      if (id.startsWith('mem:')) {
        const memId = id.slice(4);
        userMemoryService.removeMemory(memId);
        deletedCount++;
      } else {
        const media = unifiedMediaItems.find((m) => m.id === id);
        if (!media) continue;
        if (media.localKeys.length > 0) {
          localKeysToDelete.push(...media.localKeys);
        }
        if (media.canDeleteLibrary && media.libraryItemId && onDeleteLibraryItem) {
          await onDeleteLibraryItem(media.libraryItemId);
        } else if (
          !media.canDeleteLocal &&
          !media.canDeleteLibrary &&
          media.canDeleteCloudMsg &&
          media.cloudConvId &&
          media.cloudMessageId
        ) {
          await deleteMessage(media.cloudConvId, media.cloudMessageId);
          setCloudScannedMedia((prev) =>
            prev.filter((cm) => cm.messageId !== media.cloudMessageId)
          );
        }
        deletedCount++;
      }
    }

    if (localKeysToDelete.length > 0) {
      await deleteStoredMediaKeys(localKeysToDelete);
    }

    exitStorageSelectMode();
    setStorageRefreshTick((t) => t + 1);
    showStorageToast(
      isEn
        ? `Deleted ${deletedCount} selected item(s).`
        : `${deletedCount} item berhasil dihapus dari storage.`
    );
  };

  const handleSendSelectedToChat = async () => {
    if (!onSendStorageItemsToChat || isSendingToChat || selectedStorageIds.size === 0) return;
    setIsSendingToChat(true);
    try {
      const mediaItems: Array<{
        name: string;
        mediaType: 'image' | 'video' | 'document';
        mimeType: string;
        sizeBytes: number;
        previewUrl: string;
        localKeys: string[];
        noteText?: string;
      }> = [];
      const memoryTexts: string[] = [];

      for (const id of selectedStorageIds) {
        if (id.startsWith('mem:')) {
          const mem = memories.find((m) => `mem:${m.id}` === id);
          if (mem) memoryTexts.push(`[${mem.category}] ${mem.text}`);
        } else {
          const media = unifiedMediaItems.find((m) => m.id === id);
          if (media) {
            mediaItems.push({
              name: media.name,
              mediaType: media.mediaType,
              mimeType: media.mimeType,
              sizeBytes: media.sizeBytes,
              previewUrl: media.previewUrl,
              localKeys: media.localKeys,
              noteText: media.noteText,
            });
          }
        }
      }

      exitStorageSelectMode();
      await onSendStorageItemsToChat({ mediaItems, memoryTexts });
    } finally {
      setIsSendingToChat(false);
    }
  };

  const getDocumentBadgeMeta = (name: string, mimeType: string) => {
    const lowerName = (name || '').toLowerCase();
    const lowerMime = (mimeType || '').toLowerCase();
    const extMatch = lowerName.match(/\.([a-z0-9]{1,6})$/i);
    let ext = extMatch ? extMatch[1].toUpperCase() : '';
    if (!ext) {
      if (lowerMime.includes('pdf')) ext = 'PDF';
      else if (lowerMime.includes('word')) ext = 'DOC';
      else if (lowerMime.includes('sheet') || lowerMime.includes('excel')) ext = 'XLS';
      else if (lowerMime.includes('presentation') || lowerMime.includes('powerpoint')) ext = 'PPT';
      else if (lowerMime.includes('json')) ext = 'JSON';
      else if (lowerMime.includes('csv')) ext = 'CSV';
      else ext = 'DOC';
    }
    if (ext === 'PDF') {
      return {
        extLabel: 'PDF',
        badgeCls: isDark
          ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
          : 'bg-rose-100 text-rose-700 border-rose-200',
      };
    }
    if (ext === 'DOC' || ext === 'DOCX' || ext === 'RTF' || ext === 'ODT') {
      return {
        extLabel: ext,
        badgeCls: isDark
          ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
          : 'bg-blue-100 text-blue-700 border-blue-200',
      };
    }
    if (ext === 'XLS' || ext === 'XLSX' || ext === 'CSV' || ext === 'ODS') {
      return {
        extLabel: ext,
        badgeCls: isDark
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
          : 'bg-emerald-100 text-emerald-700 border-emerald-200',
      };
    }
    if (ext === 'PPT' || ext === 'PPTX' || ext === 'ODP') {
      return {
        extLabel: ext,
        badgeCls: isDark
          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
          : 'bg-amber-100 text-amber-700 border-amber-200',
      };
    }
    return {
      extLabel: ext.slice(0, 5),
      badgeCls: isDark
        ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
        : 'bg-violet-100 text-violet-700 border-violet-200',
    };
  };

  const openDocumentInspector = async (docItem: UnifiedStorageMedia) => {
    setInspectedMemory(null);
    setShowDocInlinePreview(false);
    setDocInlineText(null);
    setInspectedDocument({
      id: docItem.id,
      name: docItem.name,
      mimeType: docItem.mimeType,
      sizeBytes: docItem.sizeBytes,
      sizeLabel: docItem.sizeLabel,
      previewUrl: docItem.previewUrl,
      sourceLabel: docItem.sourceLabel,
      dateLabel: docItem.dateLabel,
      localKeys: docItem.localKeys,
      libraryItemId: docItem.libraryItemId,
      cloudConvId: docItem.cloudConvId,
      cloudMessageId: docItem.cloudMessageId,
      noteText: docItem.noteText,
      canDeleteLocal: docItem.canDeleteLocal,
      canDeleteLibrary: docItem.canDeleteLibrary,
      canDeleteCloudMsg: docItem.canDeleteCloudMsg,
    });

    if (docItem.noteText) {
      setDocInlineText(docItem.noteText);
      return;
    }

    const isTextLike =
      docItem.mimeType.startsWith('text/') ||
      docItem.mimeType === 'application/json' ||
      /\.(txt|md|markdown|csv|json|xml|html?|ya?ml|py|tsx?|jsx?|css|sql|log)$/i.test(docItem.name);

    if (isTextLike && docItem.localKeys[0]) {
      try {
        const blob = await resolveOriginalBlob(docItem.localKeys[0]);
        if (blob && blob.size <= 512 * 1024) {
          const text = await blob.text();
          setDocInlineText(text.slice(0, 8000));
        }
      } catch {}
    }
  };

  const tabs: {
    id: TabType;
    label: string;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'general',
      label: isEn ? 'General' : 'Umum',
      title: isEn ? 'General' : 'Pengaturan Umum',
      subtitle: isEn ? 'Manage your Maria AI appearance and preferences.' : 'Atur tampilan, bahasa, dan preferensi utama Maria AI.',
      icon: <Settings className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'ai',
      label: isEn ? 'AI Behavior' : 'Perilaku AI',
      title: isEn ? 'AI Behavior' : 'Perilaku & Gaya AI',
      subtitle: isEn ? 'Shape how Maria AI thinks, speaks, and formats answers.' : 'Atur gaya respon, sifat kepribadian, dan instruksi khusus.',
      icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'memory',
      label: isEn ? 'Memory' : 'Memori',
      title: isEn ? 'Memory' : 'Memori Personal',
      subtitle: isEn ? 'Manage what Maria AI remembers across chats.' : 'Kelola catatan pribadi & ekstraksi memori otomatis.',
      icon: <Brain className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'connectors',
      label: isEn ? 'Connectors' : 'Konektor',
      title: isEn ? 'Connectors' : 'Konektor & Plugin',
      subtitle: isEn ? 'Manage connected engines, services, and plugins.' : 'Kelola koneksi mesin AI dan kapabilitas plugin Maria.',
      icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'security',
      label: isEn ? 'Security' : 'Keamanan',
      title: isEn ? 'Security' : 'Keamanan & Perlindungan',
      subtitle: isEn ? 'Configure DLP shield, safety filter, and 2FA PIN.' : 'Atur DLP Shield, filter konten, dan kunci PIN 2FA.',
      icon: <Shield className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'notifications',
      label: isEn ? 'Notifications' : 'Notifikasi',
      title: isEn ? 'Notifications' : 'Preferensi Notifikasi',
      subtitle: isEn ? 'Choose which updates and alerts Maria sends.' : 'Pilih notifikasi status, agenda, dan efek suara.',
      icon: <Bell className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'voice',
      label: isEn ? 'Voice' : 'Suara AI',
      title: isEn ? 'Voice & Audio' : 'Suara & Audio',
      subtitle: isEn ? 'Configure AI voice persona, speed, and dictionary.' : 'Atur suara otomatis (TTS), persona vokal, dan kamus baca.',
      icon: <Volume2 className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'privacy',
      label: isEn ? 'Data & Privacy' : 'Data & Privasi',
      title: isEn ? 'Data & Privacy' : 'Data & Privasi',
      subtitle: isEn ? 'Control history retention, local cache, and data export.' : 'Kelola riwayat obrolan, cache lokal, dan cadangan data.',
      icon: <Database className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'storage',
      label: 'Storage',
      title: isEn ? 'Storage, Documents & Media' : 'Storage, Dokumen & Media',
      subtitle: isEn
        ? 'Manage PDF/DOC documents, memory files, and uploaded images or videos.'
        : 'Kelola file dokumen (PDF, DOC, dll), file memori, serta data upload gambar & video.',
      icon: <HardDrive className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'account',
      label: isEn ? 'Account' : 'Akun',
      title: isEn ? 'Account & Plan' : 'Akun & Langganan',
      subtitle: isEn ? 'Manage your Google sync profile and Maria PLUS plan.' : 'Kelola profil sinkronisasi, kuota model, dan Maria PLUS.',
      icon: <User className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'about',
      label: isEn ? 'About' : 'Tentang',
      title: isEn ? 'About Maria AI' : 'Tentang Maria AI',
      subtitle: isEn ? 'Application version, help center, and legal policies.' : 'Informasi aplikasi, pusat bantuan, dan kebijakan layanan.',
      icon: <Info className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const currentTabMeta = tabs.find((t) => t.id === activeTab) || tabs[0];
  const activePluginIds = settings.enabledPlugins || MARIA_PLUGINS.map((p) => p.id);

  // Shared Maria-styled compact UI primitives
  const rowBorder = isDark ? 'border-[#212333]' : 'border-slate-100';
  const titleCls = `text-[13px] font-semibold leading-snug ${isDark ? 'text-neutral-100' : 'text-slate-800'}`;
  const descCls = `text-[11.5px] leading-relaxed mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`;
  const selectCls = `px-3 py-1.5 rounded-xl border text-xs font-medium focus:outline-none cursor-pointer shrink-0 ${
    isDark
      ? 'bg-[#181a25] border-[#2b2e40] text-neutral-100'
      : 'bg-slate-50 border-slate-200 text-slate-700'
  }`;
  const actionBtnCls = `px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
    isDark
      ? 'bg-[#1d2132] hover:bg-[#272c42] text-neutral-100 border border-[#2f344d]'
      : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200'
  }`;

  const renderToggle = (checked: boolean, onChange: (val: boolean) => void, ariaLabel: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      style={checked ? { backgroundColor: activeAccentHex } : undefined}
      className={`relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
        checked ? '' : isDark ? 'bg-[#2c2f42]' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[21px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );

  const activePersonaObj =
    VOICE_PERSONAS.find((p) => p.id === (settings.voicePersona || 'wanita')) || VOICE_PERSONAS[0];

  return (
    <>
      <MediaLightboxModal media={lightboxMedia} onClose={() => setLightboxMedia(null)} />
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 ${
          isDark ? 'bg-black/80 backdrop-blur-xs' : 'bg-slate-900/45 backdrop-blur-xs'
        }`}
      >
      <div
        className={`relative w-full max-w-4xl border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] ${
          isDark
            ? 'bg-[#111218] border-[#252737] text-white'
            : 'bg-[#f8fafc] border-slate-200 text-slate-900'
        }`}
      >
        {/* Top Modal Bar (Clean single-line header like original Maria UI) */}
        <div
          className={`flex items-center justify-between gap-2.5 px-4 sm:px-6 py-3.5 border-b shrink-0 ${
            isDark ? 'border-[#212332] bg-[#151620]' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: `${activeAccentHex}1c`,
                borderColor: `${activeAccentHex}40`,
                color: activeAccentHex,
              }}
            >
              <Settings className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className={`text-sm sm:text-base font-bold tracking-tight truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {isEn ? 'Maria AI Settings' : 'Pengaturan Maria AI'}
              </h2>
              <p className={`text-[11px] truncate ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                {isEn ? 'Customize appearance, intelligence, memory, voice & security' : 'Sesuaikan tampilan, kecerdasan, memori, suara, dan keamanan'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Desktop Inline Search */}
            <div className="relative hidden md:block w-52">
              <Search
                className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                  isDark ? 'text-neutral-500' : 'text-slate-400'
                }`}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? 'Find setting...' : 'Cari setelan...'}
                className={`w-full pl-8 pr-6 py-1.5 border rounded-xl text-xs focus:outline-none ${
                  isDark
                    ? 'bg-[#191b27] border-[#2a2d3f] text-white placeholder-neutral-500'
                    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer ${
                    isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}

              {searchQuery.trim() && (
                <div
                  className={`absolute right-0 top-full mt-1.5 w-80 max-h-60 overflow-y-auto rounded-2xl border divide-y shadow-2xl z-30 ${
                    isDark
                      ? 'border-[#2a2d3f] bg-[#161824] divide-[#222536]'
                      : 'border-slate-200 bg-white divide-slate-100'
                  }`}
                >
                  {searchResults.length === 0 ? (
                    <div className={`p-3 text-xs text-center ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                      {isEn ? `No match for "${searchQuery}"` : `Tidak ada hasil untuk "${searchQuery}"`}
                    </div>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(res.tab);
                          setSearchQuery('');
                        }}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                          isDark ? 'hover:bg-[#1f2233]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {res.title}
                          </div>
                          <div className={`text-[10.5px] truncate ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {res.description}
                          </div>
                        </div>
                        <span
                          style={{ color: activeAccentHex, backgroundColor: `${activeAccentHex}18` }}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-lg shrink-0"
                        >
                          {res.tabLabel}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Mobile Compact Search Trigger */}
            <button
              type="button"
              onClick={() => setShowMobileSearch((v) => !v)}
              title={isEn ? 'Search settings' : 'Cari pengaturan'}
              className={`md:hidden w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${
                showMobileSearch
                  ? isDark
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-400'
                    : 'border-blue-300 bg-blue-50 text-blue-600'
                  : isDark
                  ? 'border-[#2d3042] bg-[#1b1d28] text-neutral-300 hover:bg-[#252838]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              title={isDark ? (isEn ? 'Switch to Light Mode' : 'Mode Terang') : (isEn ? 'Switch to Dark Mode' : 'Mode Gelap')}
              className={`w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${
                isDark
                  ? 'border-[#2d3042] bg-[#1b1d28] text-amber-300 hover:bg-[#252838]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close Settings' : 'Tutup Pengaturan'}
              className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                isDark
                  ? 'text-neutral-400 hover:text-white hover:bg-[#232535]'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Horizontal Pill Navigation Bar (Image 3 style) */}
        <div
          className={`flex md:hidden items-center px-3.5 py-2 border-b overflow-x-auto scrollbar-none gap-1.5 shrink-0 ${
            isDark ? 'border-[#1d1f2c] bg-[#13141c]' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearchQuery('');
                }}
                style={isActive ? { backgroundColor: activeAccentHex } : undefined}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                  isActive
                    ? 'text-white shadow-sm font-semibold'
                    : isDark
                    ? 'text-neutral-400 hover:text-white hover:bg-[#1c1e2a] font-medium'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 font-medium'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Expandable Mobile Search Bar */}
        {showMobileSearch && (
          <div
            className={`md:hidden px-3.5 py-2 border-b shrink-0 ${
              isDark ? 'border-[#1d1f2c] bg-[#111218]' : 'border-slate-100 bg-white'
            }`}
          >
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                  isDark ? 'text-neutral-500' : 'text-slate-400'
                }`}
              />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? 'Search settings...' : 'Cari pengaturan...'}
                className={`w-full pl-8 pr-7 py-1.5 border rounded-xl text-xs focus:outline-none ${
                  isDark
                    ? 'bg-[#191b27] border-[#2a2d3f] text-white placeholder-neutral-500'
                    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer ${
                    isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {searchQuery.trim() && (
              <div
                className={`mt-2 max-h-44 overflow-y-auto rounded-xl border divide-y ${
                  isDark
                    ? 'border-[#2a2d3f] bg-[#161824] divide-[#222536]'
                    : 'border-slate-200 bg-white divide-slate-100'
                }`}
              >
                {searchResults.length === 0 ? (
                  <div className={`p-2.5 text-xs text-center ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                    {isEn ? `No match for "${searchQuery}"` : `Tidak ada hasil untuk "${searchQuery}"`}
                  </div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(res.tab);
                        setSearchQuery('');
                        setShowMobileSearch(false);
                      }}
                      className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                        isDark ? 'hover:bg-[#1f2233]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {res.title}
                        </div>
                        <div className={`text-[10.5px] truncate ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                          {res.description}
                        </div>
                      </div>
                      <span
                        style={{ color: activeAccentHex, backgroundColor: `${activeAccentHex}18` }}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-lg shrink-0"
                      >
                        {res.tabLabel}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Body Layout: Single Panel on Mobile (<md), 2-Pane Control Center Sidebar + Panel on Desktop (md+) */}
        <div className="flex-1 min-h-0 overflow-hidden p-3 sm:p-4 md:p-5 flex flex-col md:grid md:grid-cols-[215px_1fr] md:gap-5">
          {/* Desktop-Only Left Control Center Sidebar Card (Image 1 style) */}
          <aside
            className={`hidden md:block rounded-2xl border p-3.5 h-max shrink-0 ${
              isDark
                ? 'bg-[#151620] border-[#242636]'
                : 'bg-white border-slate-200/90 shadow-xs'
            }`}
          >
            <div className="px-2 pb-2.5">
              <div
                style={{ color: activeAccentHex }}
                className="text-sm font-bold tracking-tight"
              >
                Maria AI
              </div>
              <div className={`text-[9.5px] font-semibold tracking-[0.16em] uppercase mt-0.5 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                CONTROL CENTER
              </div>
            </div>

            <nav className="grid grid-cols-1 gap-1">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    style={
                      isActive
                        ? {
                            backgroundColor: `${activeAccentHex}18`,
                            color: activeAccentHex,
                          }
                        : undefined
                    }
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-[12px] text-left cursor-pointer transition-colors ${
                      isActive
                        ? 'font-bold'
                        : isDark
                        ? 'text-neutral-400 hover:text-neutral-200 hover:bg-[#1d1f2c] font-medium'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                    }`}
                  >
                    {tab.icon}
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Clean Panel Card */}
          <main
            className={`flex-1 min-h-0 overflow-hidden rounded-2xl border flex flex-col ${
              isDark
                ? 'bg-[#151620] border-[#242636]'
                : 'bg-white border-slate-200/90 shadow-xs'
            }`}
          >
            {/* Panel Header (Custom Ringkasan memori top bar for Memory tab; Standard header for other tabs) */}
            {activeTab === 'memory' ? (
              <div
                ref={memoryMenuRef}
                className={`relative px-4 sm:px-5 py-3.5 border-b shrink-0 flex items-center justify-between gap-3 ${rowBorder}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowMemoryMenu(false);
                    if (memorySubView !== 'summary') {
                      setMemorySubView('summary');
                    } else {
                      setActiveTab('general');
                    }
                  }}
                  aria-label={isEn ? 'Back' : 'Kembali'}
                  className={`w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                    isDark
                      ? 'bg-[#1d1f2b] border-[#2d3042] text-neutral-100 hover:bg-[#262938]'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div className="min-w-0 text-center flex-1">
                  <h3 className={`text-sm sm:text-base font-bold tracking-tight truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {memorySubView === 'about'
                      ? isEn
                        ? 'About memory'
                        : 'Tentang memori'
                      : memorySubView === 'notes'
                      ? isEn
                        ? `Saved Notes (${memories.length})`
                        : `Catatan Memori (${memories.length})`
                      : isEn
                      ? 'Memory summary'
                      : 'Ringkasan memori'}
                  </h3>
                  <p className={`text-[11px] truncate mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                    {isReloadingMemorySummary
                      ? isEn
                        ? 'Updating summary...'
                        : 'Memperbarui ringkasan...'
                      : formatRelativeMemoryTime(settings.memorySummaryUpdatedAt, isEn)}
                  </p>
                </div>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowMemoryMenu((v) => !v)}
                    aria-label={isEn ? 'Memory options' : 'Opsi memori'}
                    className={`w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#1d1f2b] border-[#2d3042] text-neutral-100 hover:bg-[#262938]'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {showMemoryMenu && (
                    <div
                      className={`absolute right-0 top-11 w-60 rounded-2xl border shadow-2xl p-1.5 z-40 ${
                        isDark
                          ? 'bg-[#1c1d24] border-[#2f313e]'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowMemoryMenu(false);
                          setMemorySubView((prev) => (prev === 'about' ? 'summary' : 'about'));
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium flex items-center gap-3 cursor-pointer ${
                          isDark
                            ? 'text-neutral-100 hover:bg-white/8'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Info className="w-4 h-4 shrink-0" />
                        <span>{isEn ? 'About memory' : 'Tentang memori'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isReloadingMemorySummary}
                        onClick={async () => {
                          setShowMemoryMenu(false);
                          setIsReloadingMemorySummary(true);
                          setMemoryNotice(null);
                          try {
                            const activeName =
                              user?.displayName?.trim() ||
                              user?.email?.split('@')[0]?.trim() ||
                              (settings.username && settings.username.toLowerCase() !== 'user'
                                ? settings.username.trim()
                                : '');
                            const res = await authFetch('/api/memory-summary', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                memories: memories.map((m) => ({ text: m.text, category: m.category })),
                                userName: activeName,
                                conversationTitles: conversations.slice(0, 12).map((c) => c.title),
                                recentExcerpts: messages
                                  .filter((m) => m.content && m.content.trim())
                                  .slice(-10)
                                  .map((m) => `${m.role === 'user' ? 'User' : 'Maria'}: ${m.content.slice(0, 220)}`),
                                language: settings.language || (isEn ? 'English' : 'Indonesia'),
                              }),
                            });
                            if (!res.ok) throw new Error('API fallback');
                            const data = await res.json();
                            const sections: MemorySummarySection[] =
                              Array.isArray(data?.sections) && data.sections.length > 0
                                ? data.sections
                                : buildStructuredMemorySummary(memories, activeName, isEn);
                            const nowIso = new Date().toISOString();
                            handleUpdate({
                              memorySummarySections: sections,
                              memorySummary:
                                typeof data?.summaryText === 'string' && data.summaryText.trim()
                                  ? data.summaryText.trim()
                                  : sections.map((s) => `${s.title}: ${s.body}`).join('\n\n'),
                              memorySummaryUpdatedAt: nowIso,
                            });
                            setMemoryNotice(
                              isEn ? 'Memory summary refreshed.' : 'Ringkasan memori diperbarui.'
                            );
                          } catch {
                            const activeName =
                              user?.displayName?.trim() ||
                              user?.email?.split('@')[0]?.trim() ||
                              (settings.username && settings.username.toLowerCase() !== 'user'
                                ? settings.username.trim()
                                : '');
                            const fallbackSections = buildStructuredMemorySummary(memories, activeName, isEn);
                            handleUpdate({
                              memorySummarySections: fallbackSections,
                              memorySummary: fallbackSections.map((s) => `${s.title}: ${s.body}`).join('\n\n'),
                              memorySummaryUpdatedAt: new Date().toISOString(),
                            });
                            setMemoryNotice(
                              isEn ? 'Memory summary refreshed.' : 'Ringkasan memori diperbarui.'
                            );
                          } finally {
                            setIsReloadingMemorySummary(false);
                            setMemorySubView('summary');
                            window.setTimeout(() => setMemoryNotice(null), 2600);
                          }
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium flex items-center gap-3 cursor-pointer disabled:opacity-50 ${
                          isDark
                            ? 'text-neutral-100 hover:bg-white/8'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <RotateCw className={`w-4 h-4 shrink-0 ${isReloadingMemorySummary ? 'animate-spin' : ''}`} />
                        <span>{isEn ? 'Reload summary' : 'Muat ulang ringkasan'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowMemoryMenu(false);
                          const nextEnabled = settings.memoryEnabled === false;
                          handleUpdate('memoryEnabled', nextEnabled);
                          setMemoryNotice(
                            nextEnabled
                              ? isEn
                                ? 'Memory enabled.'
                                : 'Memori diaktifkan.'
                              : isEn
                              ? 'Memory disabled.'
                              : 'Memori dinonaktifkan.'
                          );
                          window.setTimeout(() => setMemoryNotice(null), 2600);
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium flex items-center gap-3 cursor-pointer ${
                          settings.memoryEnabled === false
                            ? isDark
                              ? 'text-emerald-400 hover:bg-emerald-500/10'
                              : 'text-emerald-600 hover:bg-emerald-50'
                            : isDark
                            ? 'text-rose-500 hover:bg-rose-500/10'
                            : 'text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        {settings.memoryEnabled === false ? (
                          <>
                            <Check className="w-4 h-4 shrink-0" />
                            <span>{isEn ? 'Enable memory' : 'Aktifkan memori'}</span>
                          </>
                        ) : (
                          <>
                            <Trash2 className="w-4 h-4 shrink-0" />
                            <span>{isEn ? 'Disable memory' : 'Nonaktifkan memori'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className={`px-5 py-4 border-b shrink-0 ${rowBorder}`}>
                <h3 className={`text-base sm:text-lg font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {currentTabMeta.title}
                </h3>
                <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {currentTabMeta.subtitle}
                </p>
              </div>
            )}

            {/* Clean Divider-Separated Settings Rows */}
            <div className="flex-1 overflow-y-auto px-5 py-1 divide-y divide-transparent">
              {/* TAB 1: GENERAL */}
              {activeTab === 'general' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  {/* Display Name */}
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Display Name' : 'Nama Panggilan'}</div>
                      <div className={descCls}>{isEn ? 'How Maria addresses you in chats.' : 'Sapaan pribadi Anda di dalam percakapan.'}</div>
                    </div>
                    <input
                      type="text"
                      value={
                        settings.username && settings.username.toLowerCase() !== 'user'
                          ? settings.username
                          : user?.displayName || ''
                      }
                      onChange={(e) => handleUpdate('username', e.target.value)}
                      placeholder={user?.displayName || (isEn ? 'Your name' : 'Nama Anda')}
                      className={`w-36 sm:w-48 px-3 py-1.5 border rounded-xl text-xs focus:outline-none shrink-0 ${
                        isDark ? 'bg-[#181a25] border-[#2b2e40] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  </div>

                  {/* Theme Mode (Compact 3-way segmented control) */}
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Appearance Mode' : 'Mode Tampilan'}</div>
                      <div className={descCls}>{isEn ? 'Follow device system, dark OLED, or light.' : 'Pilih tampilan sistem, gelap OLED, atau terang.'}</div>
                    </div>
                    <div
                      className={`inline-flex p-0.5 rounded-xl border shrink-0 ${
                        isDark ? 'bg-[#101219] border-[#262839]' : 'bg-slate-100 border-slate-200'
                      }`}
                    >
                      {([
                        { id: 'system', label: isEn ? 'System' : 'Sistem' },
                        { id: 'dark', label: isEn ? 'Dark' : 'Gelap' },
                        { id: 'light', label: isEn ? 'Light' : 'Terang' },
                      ] as const).map((m) => {
                        const active = theme === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleSelectTheme(m.id)}
                            style={active ? { backgroundColor: activeAccentHex, color: '#ffffff' } : undefined}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                              active ? 'shadow-xs' : isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Accent Color Circles (Free Standard + Paid Flagship Exclusive) */}
                  <div className="py-3.5 space-y-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <div className={titleCls}>{isEn ? 'Accent Color' : 'Warna Aksen'}</div>
                        <div className={descCls}>
                          {isEn ? 'Primary highlight across buttons & active tabs' : 'Warna sorotan utama tombol dan menu aktif'}
                          {' · '}
                          <span className={isDark ? 'text-neutral-200 font-medium' : 'text-slate-700 font-medium'}>
                            {effectiveAccent.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Standard (Free) Colors */}
                    <div className="space-y-1.5">
                      <div className={`text-[11px] font-medium ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                        {isEn ? 'Standard · Free' : 'Standar · Gratis'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {ACCENT_COLORS.filter((acc) => !acc.isPremium).map((acc) => {
                          const isSelected = effectiveAccent.id === acc.id;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              title={acc.label}
                              aria-label={acc.label}
                              onClick={() => {
                                setLockedAccentAttempt(null);
                                handleUpdate('accentColor', acc.id);
                              }}
                              style={{ backgroundColor: acc.hex }}
                              className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                                isSelected
                                  ? 'scale-110 ring-2 ring-offset-2 ring-slate-400/80'
                                  : 'opacity-85 hover:opacity-100 hover:scale-105'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Flagship Exclusive (Paid / Maria PLUS) Colors */}
                    <div className="space-y-1.5 pt-1">
                      <div className={`flex items-center gap-1.5 text-[11px] font-medium ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                        {settings.isPlus ? (
                          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                        )}
                        <span>
                          {isEn
                            ? 'Flagship Collection · Maria PLUS'
                            : 'Koleksi Eksklusif · Maria PLUS'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {ACCENT_COLORS.filter((acc) => acc.isPremium).map((acc) => {
                          const isLocked = !settings.isPlus;
                          const isSelected = !isLocked && effectiveAccent.id === acc.id;
                          const isPreviewed = lockedAccentAttempt?.id === acc.id;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              title={
                                isLocked
                                  ? `${acc.label} (${isEn ? 'Maria PLUS Exclusive' : 'Eksklusif Maria PLUS'})`
                                  : acc.label
                              }
                              aria-label={
                                isLocked
                                  ? `${acc.label} - ${isEn ? 'Locked, requires Maria PLUS' : 'Terkunci, khusus Maria PLUS'}`
                                  : acc.label
                              }
                              onClick={() => {
                                if (isLocked) {
                                  if (lockedAccentAttempt?.id === acc.id) {
                                    onClose();
                                    onOpenPlusModal?.();
                                  } else {
                                    setLockedAccentAttempt(acc);
                                  }
                                  return;
                                }
                                setLockedAccentAttempt(null);
                                handleUpdate('accentColor', acc.id);
                              }}
                              style={{ background: acc.gradient || acc.hex }}
                              className={`relative w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                                isSelected || isPreviewed
                                  ? 'scale-110 ring-2 ring-offset-2 ring-amber-400/90'
                                  : isLocked
                                  ? 'opacity-90 hover:opacity-100 hover:scale-105'
                                  : 'opacity-90 hover:opacity-100 hover:scale-105'
                              }`}
                            >
                              {isSelected ? (
                                <Check className="w-3.5 h-3.5 text-white stroke-[3] drop-shadow" />
                              ) : isLocked ? (
                                <Lock className="w-3.5 h-3.5 text-white/95 drop-shadow" strokeWidth={2.25} />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {lockedAccentAttempt && !settings.isPlus && (
                        <div
                          className={`mt-2.5 p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                            isDark
                              ? 'bg-[#151722] border-[#292c3e] text-neutral-200'
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-5 h-5 rounded-full shrink-0 ring-1 ring-white/20"
                              style={{ background: lockedAccentAttempt.gradient || lockedAccentAttempt.hex }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {lockedAccentAttempt.label}
                              </div>
                              <div className={`text-[11px] truncate ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                {isEn
                                  ? 'Exclusive signature gradient available on Maria PLUS.'
                                  : 'Warna gradien eksklusif tersedia untuk pengguna Maria PLUS.'}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenPlusModal?.();
                            }}
                            style={{ background: lockedAccentAttempt.gradient || lockedAccentAttempt.hex }}
                            className="px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold shadow-sm hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {isEn ? 'Unlock with PLUS' : 'Buka dengan PLUS'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Language */}
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Language' : 'Bahasa Antarmuka'}</div>
                      <div className={descCls}>{isEn ? 'Choose your preferred application language.' : 'Pilih bahasa antarmuka aplikasi Maria AI.'}</div>
                    </div>
                    <select
                      value={settings.language || 'Indonesia'}
                      onChange={(e) => handleUpdate('language', e.target.value as any)}
                      className={selectCls}
                    >
                      <option value="Indonesia">Indonesia</option>
                      <option value="English">English</option>
                    </select>
                  </div>

                  {/* Fast Answers */}
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Fast Answers' : 'Jawaban Cepat'}</div>
                      <div className={descCls}>{isEn ? 'Prioritize concise, low-latency replies.' : 'Prioritaskan jawaban lebih singkat & cepat.'}</div>
                    </div>
                    {renderToggle(Boolean(settings.fastAnswers), (v) => handleUpdate('fastAnswers', v), 'Fast Answers')}
                  </div>

                  {/* Auto Web Search */}
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Auto Web Search' : 'Pencarian Web Otomatis'}</div>
                      <div className={descCls}>{isEn ? 'Enable live Google Search by default.' : 'Aktifkan penelusuran Google secara bawaan.'}</div>
                    </div>
                    {renderToggle(
                      settings.webSearchDefault !== false,
                      (val) => {
                        try {
                          localStorage.setItem('maria_web_search_active', String(val));
                        } catch {}
                        handleUpdate('webSearchDefault', val);
                      },
                      'Auto Web Search'
                    )}
                  </div>

                  {/* Home Suggestions */}
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Home Suggestions' : 'Saran Topik Beranda'}</div>
                      <div className={descCls}>{isEn ? 'Show starter prompts on new chat screen.' : 'Tampilkan kartu ide cepat di halaman awal chat.'}</div>
                    </div>
                    {renderToggle(
                      settings.homepageSuggestions !== false,
                      (v) => handleUpdate('homepageSuggestions', v),
                      'Home Topic Suggestions'
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: AI BEHAVIOR */}
              {activeTab === 'ai' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Response Style' : 'Gaya Respon AI'}</div>
                      <div className={descCls}>
                        {(isEn ? EN_TONE_MAP[settings.tone]?.description : TONE_OPTIONS.find((t) => t.value === settings.tone)?.description) ||
                          (isEn ? 'Choose Maria default communication tone.' : 'Pilih gaya penyampaian utama Maria.')}
                      </div>
                    </div>
                    <select
                      value={settings.tone}
                      onChange={(e) => handleUpdate('tone', e.target.value as any)}
                      className={selectCls}
                    >
                      {TONE_OPTIONS.map((t) => {
                        const d = isEn ? EN_TONE_MAP[t.value] || t : t;
                        return (
                          <option key={t.value} value={t.value}>
                            {d.label}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Vocabulary & Greeting Style' : 'Gaya Bahasa & Sapaan'}</div>
                      <div className={descCls}>{isEn ? 'Pick formality level and phrasing.' : 'Pilih tingkat kefasihan & nuansa sapaan Maria.'}</div>
                    </div>
                    <select
                      value={settings.languageStyle || 'Baku'}
                      onChange={(e) => handleUpdate('languageStyle', e.target.value as any)}
                      className={selectCls}
                    >
                      {LANGUAGE_STYLE_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>
                          {isEn ? st.labelEn : st.value}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Warmth' : 'Kehangatan'}</div>
                      <div className={descCls}>{isEn ? 'Empathetic, friendly, and approachable replies.' : 'Jawaban empatik dan bersahabat.'}</div>
                    </div>
                    {renderToggle(
                      settings.personalityWarmth !== false,
                      (v) => handleUpdate('personalityWarmth', v),
                      'Warmth'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Enthusiasm' : 'Antusiasme'}</div>
                      <div className={descCls}>{isEn ? 'Expressive, upbeat, and spirited tone.' : 'Nada bicara lebih ekspresif dan bersemangat.'}</div>
                    </div>
                    {renderToggle(
                      Boolean(settings.personalityEnthusiasm),
                      (v) => handleUpdate('personalityEnthusiasm', v),
                      'Enthusiasm'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Structured Formatting' : 'Format Terstruktur'}</div>
                      <div className={descCls}>{isEn ? 'Organize long answers with headings & lists.' : 'Susun jawaban rapi dengan poin dan subjudul.'}</div>
                    </div>
                    {renderToggle(
                      settings.personalityStructured !== false,
                      (v) => handleUpdate('personalityStructured', v),
                      'Structured'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Controlled Autonomous Mode' : 'Mode Otonom Terkontrol'}</div>
                      <div className={descCls}>
                        {isEn
                          ? 'Maria proactively breaks down goals, chooses tools/search, verifies answers, and makes low-risk decisions while asking confirmation for sensitive actions.'
                          : 'Maria berinisiatif memecah masalah, memilih pencarian/alat sendiri, memverifikasi solusi, dan mengambil keputusan aman—dengan konfirmasi untuk aksi sensitif.'}
                      </div>
                    </div>
                    {renderToggle(
                      Boolean(settings.autonomousMode),
                      (v) => handleUpdate('autonomousMode', v),
                      'Controlled Autonomous Mode'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Enter to Send' : 'Tekan Enter untuk Mengirim'}</div>
                      <div className={descCls}>
                        {Boolean(settings.enterToSend)
                          ? isEn
                            ? 'Use Shift + Enter to add a new line.'
                            : 'Gunakan Shift + Enter untuk baris baru.'
                          : isEn
                          ? 'Off by default: Enter creates a new line or paragraph (tap Send or Ctrl+Enter to send).'
                          : 'Nonaktif default: tombol Enter membuat baris/paragraf baru (tekan Kirim atau Ctrl+Enter untuk mengirim).'}
                      </div>
                    </div>
                    {renderToggle(
                      Boolean(settings.enterToSend),
                      (v) => handleUpdate('enterToSend', v),
                      'Enter to Send'
                    )}
                  </div>

                  <div className="py-3.5 space-y-2">
                    <div>
                      <div className={titleCls}>{isEn ? 'Custom Instructions' : 'Instruksi Kustom (Custom Prompt)'}</div>
                      <div className={descCls}>{isEn ? 'Extra rules or persona instructions always sent to Maria.' : 'Aturan atau karakter tambahan yang selalu diikuti Maria.'}</div>
                    </div>
                    <textarea
                      rows={2}
                      value={settings.customPrompt}
                      onChange={(e) => handleUpdate('customPrompt', e.target.value)}
                      placeholder={
                        isEn
                          ? 'Example: Answer concisely, use bullet points, avoid fluff...'
                          : 'Contoh: Jawab ringkas pakai poin, santai namun jelas...'
                      }
                      className={`w-full px-3 py-2 border rounded-xl text-xs focus:outline-none ${
                        isDark ? 'bg-[#181a25] border-[#2b2e40] text-white placeholder-neutral-500' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* TAB 3: MEMORY (EDITORIAL RINGKASAN MEMORI + ABOUT + NOTES MANAGER) */}
              {activeTab === 'memory' && (() => {
                const activeName =
                  user?.displayName?.trim() ||
                  user?.email?.split('@')[0]?.trim() ||
                  (settings.username && settings.username.toLowerCase() !== 'user' ? settings.username : '');
                const sections: MemorySummarySection[] =
                  Array.isArray(settings.memorySummarySections) && settings.memorySummarySections.length > 0
                    ? settings.memorySummarySections
                    : buildStructuredMemorySummary(memories, activeName, isEn);

                return (
                  <div className="py-4 space-y-5">
                    {memoryNotice && (
                      <div
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium border ${
                          isDark
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}
                      >
                        {memoryNotice}
                      </div>
                    )}

                    {/* Cloud Sync & Auto Deep Memory Controls */}
                    <div
                      className={`p-3.5 rounded-2xl border space-y-3 ${
                        isDark
                          ? 'bg-[#141620] border-[#252838]'
                          : 'bg-slate-50/80 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Cloud
                            className={`w-4 h-4 shrink-0 ${
                              user?.uid ? 'text-emerald-500' : 'text-neutral-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                              {user?.uid
                                ? isEn
                                  ? 'Cloud Memory Sync Active'
                                  : 'Sinkronisasi Memori Cloud Aktif'
                                : isEn
                                ? 'Local Memory Only (Sign in to Sync)'
                                : 'Memori Lokal (Masuk Akun untuk Sinkron Cloud)'}
                            </div>
                            <div className={`text-[11px] truncate ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                              {user?.uid
                                ? isEn
                                  ? 'Saved notes & profile preferences sync across devices automatically.'
                                  : 'Catatan ingatan & profil tersimpan otomatis di cloud lintas sesi.'
                                : isEn
                                ? 'Sign in with Google so Maria remembers you across all devices.'
                                : 'Masuk dengan Google agar Maria mengingatmu di semua perangkat.'}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className={`pt-2.5 border-t flex items-center justify-between gap-3 ${rowBorder}`}>
                        <div className="min-w-0">
                          <div className={`text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {isEn ? 'AI Auto-Extract Deep Memories' : 'Ekstraksi Memori Otomatis Berbasis AI'}
                          </div>
                          <div className={`text-[11px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isEn
                              ? 'Automatically capture identity, preferences, projects, goals, & updates from chats.'
                              : 'Otomatis mengenali profil, gaya respon, proyek aktif, target, & pembaruan fakta saat mengobrol.'}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={settings.autoMemoryExtraction !== false}
                          onClick={() => {
                            const nextVal = settings.autoMemoryExtraction === false;
                            handleUpdate('autoMemoryExtraction', nextVal);
                          }}
                          style={{
                            backgroundColor:
                              settings.autoMemoryExtraction !== false
                                ? activeAccentHex
                                : isDark
                                ? '#2c3042'
                                : '#cbd5e1',
                          }}
                          className="w-10 h-5.5 rounded-full relative transition-colors shrink-0 cursor-pointer"
                        >
                          <span
                            className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                              settings.autoMemoryExtraction !== false ? 'translate-x-5' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {settings.memoryEnabled === false && (
                      <div
                        className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 ${
                          isDark
                            ? 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        <span className="text-xs leading-snug">
                          {isEn
                            ? 'Memory is currently disabled. Maria will not record new preferences.'
                            : 'Memori sedang dinonaktifkan. Maria tidak menyimpan catatan konteks baru.'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdate('memoryEnabled', true)}
                          style={{ backgroundColor: activeAccentHex }}
                          className="px-3 py-1 rounded-xl text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                        >
                          {isEn ? 'Enable' : 'Aktifkan'}
                        </button>
                      </div>
                    )}

                    {/* SUBVIEW 1: EDITORIAL RINGKASAN MEMORI (SCREENSHOT 1 STYLE) */}
                    {memorySubView === 'summary' && (
                      <div className="space-y-6">
                        {isReloadingMemorySummary ? (
                          <div className="space-y-5 py-2">
                            {[0, 1, 2].map((idx) => (
                              <div key={idx} className="space-y-2 animate-pulse">
                                <div className={`h-4 w-28 rounded-lg ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
                                <div className={`h-3.5 w-full rounded-lg ${isDark ? 'bg-white/6' : 'bg-slate-100'}`} />
                                <div className={`h-3.5 w-11/12 rounded-lg ${isDark ? 'bg-white/6' : 'bg-slate-100'}`} />
                                <div className={`h-3.5 w-4/5 rounded-lg ${isDark ? 'bg-white/6' : 'bg-slate-100'}`} />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-6">
                            {sections.map((sec, idx) => (
                              <section key={`${sec.title}-${idx}`} className="space-y-2">
                                <h4
                                  className={`text-[15px] sm:text-base font-bold tracking-tight ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                  }`}
                                >
                                  {sec.title}
                                </h4>
                                <p
                                  className={`text-[13.5px] leading-[1.7] whitespace-pre-line break-words ${
                                    isDark ? 'text-neutral-300' : 'text-slate-600'
                                  }`}
                                >
                                  {sec.body}
                                </p>
                              </section>
                            ))}
                          </div>
                        )}

                        {/* Permanent Bio & Response Preferences synced to Cloud */}
                        <div
                          className={`p-3.5 rounded-2xl border space-y-3 ${
                            isDark ? 'bg-[#141620] border-[#252838]' : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <label className={`block text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                              {isEn ? 'Core Profile / Bio About You' : 'Profil Singkat Tentang Kamu'}
                            </label>
                            <textarea
                              rows={2}
                              value={bioDraft}
                              onChange={(e) => setBioDraft(e.target.value)}
                              onBlur={() => {
                                if (bioDraft.trim() !== (settings.userBio || '').trim()) {
                                  handleUpdate('userBio', bioDraft.trim());
                                }
                              }}
                              placeholder={
                                isEn
                                  ? 'e.g. Full-stack developer from Jakarta building AI apps...'
                                  : 'Misal: Developer web & Android dari Bandung, sedang mengembangkan proyek AI...'
                              }
                              className={`w-full px-3 py-2 border rounded-xl text-xs resize-none focus:outline-none ${
                                isDark
                                  ? 'bg-[#181a25] border-[#2b2e40] text-white placeholder-neutral-500'
                                  : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                              }`}
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className={`block text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                              {isEn ? 'Preferred Response Style' : 'Preferensi Gaya & Format Jawaban'}
                            </label>
                            <textarea
                              rows={2}
                              value={prefDraft}
                              onChange={(e) => setPrefDraft(e.target.value)}
                              onBlur={() => {
                                if (prefDraft.trim() !== (settings.responsePreferences || '').trim()) {
                                  handleUpdate('responsePreferences', prefDraft.trim());
                                }
                              }}
                              placeholder={
                                isEn
                                  ? 'e.g. Answer concisely, show TypeScript examples directly...'
                                  : 'Misal: Jawab langsung ke inti, sertakan contoh kode lengkap & langkah praktis...'
                              }
                              className={`w-full px-3 py-2 border rounded-xl text-xs resize-none focus:outline-none ${
                                isDark
                                  ? 'bg-[#181a25] border-[#2b2e40] text-white placeholder-neutral-500'
                                  : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                              }`}
                            />
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                handleUpdate({
                                  userBio: bioDraft.trim(),
                                  responsePreferences: prefDraft.trim(),
                                });
                                setMemoryNotice(
                                  isEn ? 'Profile preferences saved & synced.' : 'Profil & preferensi tersimpan.'
                                );
                                window.setTimeout(() => setMemoryNotice(null), 2400);
                              }}
                              style={{ backgroundColor: activeAccentHex }}
                              className="px-3 py-1.5 rounded-xl text-[11px] font-semibold text-white cursor-pointer"
                            >
                              {isEn ? 'Save Profile' : 'Simpan Profil'}
                            </button>
                          </div>
                        </div>

                        <div
                          className={`pt-4 border-t flex flex-wrap items-center justify-between gap-2 ${rowBorder}`}
                        >
                          <button
                            type="button"
                            onClick={() => setMemorySubView('notes')}
                            className={`text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                              isDark
                                ? 'text-neutral-400 hover:text-white'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            <span>
                              {isEn
                                ? `Manage saved notes (${memories.length})`
                                : `Kelola catatan memori (${memories.length})`}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setMemorySubView('about')}
                            className={`text-xs font-medium cursor-pointer ${
                              isDark
                                ? 'text-neutral-400 hover:text-white'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {isEn ? 'About memory' : 'Tentang memori'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* SUBVIEW 2: TENTANG MEMORI */}
                    {memorySubView === 'about' && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <h4 className={`text-[15px] font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {isEn ? 'How Maria Memory Works' : 'Bagaimana Memori Maria Bekerja'}
                          </h4>
                          <p className={`text-[13.5px] leading-[1.68] ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                            {isEn
                              ? 'Maria automatically remembers helpful preferences, identity details, projects, and recurring workflows so you do not have to repeat yourself in new conversations.'
                              : 'Maria secara otomatis mengingat preferensi komunikasi, identitas, proyek yang sedang kamu kerjakan, serta kebiasaan kerjamu agar kamu tidak perlu mengulang konteks di setiap obrolan baru.'}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <h4 className={`text-[15px] font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {isEn ? 'Control & Privacy' : 'Kontrol & Privasi Penuh'}
                          </h4>
                          <p className={`text-[13.5px] leading-[1.68] ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                            {isEn
                              ? 'You can reload this summary anytime from the top-right menu, edit or remove individual memory notes, or disable memory completely. Temporary chats never write to your saved memory.'
                              : 'Kamu dapat memuat ulang ringkasan kapan saja lewat menu titik tiga, menambah atau menghapus catatan memori satuan, maupun menonaktifkan memori sepenuhnya. Mode Obrolan Sementara tidak pernah menyimpan data ke memori.'}
                          </p>
                        </div>

                        <div className="pt-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setMemorySubView('notes')}
                            style={{ backgroundColor: activeAccentHex }}
                            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                          >
                            {isEn
                              ? `Manage Notes (${memories.length})`
                              : `Kelola Catatan (${memories.length})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMemorySubView('summary')}
                            className={actionBtnCls}
                          >
                            {isEn ? 'Back to Summary' : 'Kembali ke Ringkasan'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* SUBVIEW 3: CATATAN MEMORI TERSIMPAN (EDIT / TAMBAH / HAPUS) */}
                    {memorySubView === 'notes' && (
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className={titleCls}>
                              {isEn ? `Saved Notes (${memories.length})` : `Catatan Memori (${memories.length})`}
                            </div>
                            <div className={descCls}>
                              {isEn
                                ? 'Individual facts used to build your memory summary.'
                                : 'Fakta pribadi yang dipakai untuk menyusun ringkasan memori.'}
                            </div>
                          </div>
                          {memories.length > 0 && (
                            <button
                              type="button"
                              onClick={() => userMemoryService.clearMemories()}
                              className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer shrink-0"
                            >
                              {isEn ? 'Clear All' : 'Hapus Semua'}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={newMemoryText}
                            onChange={(e) => setNewMemoryText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && newMemoryText.trim()) {
                                userMemoryService.addMemory(newMemoryText, newMemoryCategory, 'manual');
                                setNewMemoryText('');
                              }
                            }}
                            placeholder={isEn ? 'Add a memory note...' : 'Tambah fakta baru (misal: Saya suka TypeScript)...'}
                            className={`flex-1 px-3 py-1.5 border rounded-xl text-xs focus:outline-none ${
                              isDark ? 'bg-[#181a25] border-[#2b2e40] text-white placeholder-neutral-500' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                            }`}
                          />
                          <div className="flex gap-1.5 shrink-0">
                            <select
                              value={newMemoryCategory}
                              onChange={(e) => setNewMemoryCategory(e.target.value as any)}
                              className={selectCls}
                            >
                              <option value="personal">Personal</option>
                              <option value="preferences">{isEn ? 'Preferences' : 'Preferensi'}</option>
                              <option value="work">{isEn ? 'Work' : 'Pekerjaan'}</option>
                              <option value="goals">{isEn ? 'Goals' : 'Target'}</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                if (newMemoryText.trim()) {
                                  userMemoryService.addMemory(newMemoryText, newMemoryCategory, 'manual');
                                  setNewMemoryText('');
                                }
                              }}
                              style={{ backgroundColor: activeAccentHex }}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{isEn ? 'Add' : 'Tambah'}</span>
                            </button>
                          </div>
                        </div>

                        {memories.length > 0 && (
                          <div className={`divide-y max-h-72 overflow-y-auto rounded-2xl border ${isDark ? 'border-[#252738] divide-[#212333] bg-[#12141c]' : 'border-slate-200 divide-slate-100 bg-slate-50/70'}`}>
                            {memories.map((m) => (
                              <div key={m.id} className="px-3 py-2.5 text-xs space-y-1.5">
                                {editingMemoryId === m.id ? (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      value={editingMemoryText}
                                      onChange={(e) => setEditingMemoryText(e.target.value)}
                                      className={`w-full px-2.5 py-1.5 border rounded-xl text-xs focus:outline-none ${
                                        isDark
                                          ? 'bg-[#181a25] border-[#2b2e40] text-white'
                                          : 'bg-white border-slate-200 text-slate-900'
                                      }`}
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                      <select
                                        value={editingMemoryCategory}
                                        onChange={(e) => setEditingMemoryCategory(e.target.value as any)}
                                        className={selectCls}
                                      >
                                        <option value="personal">Personal</option>
                                        <option value="preferences">{isEn ? 'Preferences' : 'Preferensi'}</option>
                                        <option value="work">{isEn ? 'Work' : 'Pekerjaan'}</option>
                                        <option value="goals">{isEn ? 'Goals' : 'Target'}</option>
                                        <option value="other">{isEn ? 'Other' : 'Lainnya'}</option>
                                      </select>
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditingMemoryId(null)}
                                          className={actionBtnCls}
                                        >
                                          {isEn ? 'Cancel' : 'Batal'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (editingMemoryText.trim()) {
                                              userMemoryService.updateMemory(
                                                m.id,
                                                editingMemoryText,
                                                editingMemoryCategory
                                              );
                                            }
                                            setEditingMemoryId(null);
                                          }}
                                          style={{ backgroundColor: activeAccentHex }}
                                          className="px-2.5 py-1 rounded-xl text-[11px] font-semibold text-white cursor-pointer"
                                        >
                                          {isEn ? 'Save' : 'Simpan'}
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                          className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                            m.category === 'personal'
                                              ? 'bg-blue-500/15 text-blue-500'
                                              : m.category === 'preferences'
                                              ? 'bg-purple-500/15 text-purple-500'
                                              : m.category === 'work'
                                              ? 'bg-amber-500/15 text-amber-500'
                                              : 'bg-emerald-500/15 text-emerald-500'
                                          }`}
                                        >
                                          {m.category}
                                        </span>
                                        {(m.importance ?? 3) >= 4 && (
                                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 shrink-0">
                                            {isEn ? 'Core' : 'Inti'}
                                          </span>
                                        )}
                                        {(m.reinforcementCount ?? 1) >= 2 && (
                                          <span className={`text-[9px] font-medium px-1.5 py-0.5 rounded shrink-0 ${isDark ? 'bg-white/8 text-neutral-300' : 'bg-slate-200/70 text-slate-600'}`}>
                                            ×{m.reinforcementCount}
                                          </span>
                                        )}
                                        <span className={`text-[9px] ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                                          {m.source === 'auto' ? 'Auto AI' : 'Manual'}
                                        </span>
                                      </div>
                                      <div className={`break-words leading-relaxed ${isDark ? 'text-neutral-200' : 'text-slate-700'}`}>
                                        {m.text}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMemoryId(m.id);
                                          setEditingMemoryText(m.text);
                                          setEditingMemoryCategory(m.category);
                                        }}
                                        className="p-1 text-neutral-400 hover:text-blue-500 cursor-pointer"
                                        title={isEn ? 'Edit' : 'Edit'}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => userMemoryService.removeMemory(m.id)}
                                        className="p-1 text-neutral-400 hover:text-rose-500 cursor-pointer"
                                        title={isEn ? 'Delete' : 'Hapus'}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="pt-1 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setMemorySubView('summary')}
                            className={actionBtnCls}
                          >
                            {isEn ? 'Back to Summary' : 'Lihat Ringkasan'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 4: CONNECTORS */}
              {activeTab === 'connectors' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Plugins & External Connectors' : 'Plugin & Konektor Eksternal'}</div>
                      <div className={descCls}>
                        {isEn
                          ? 'Third-party app connectors and custom plugin directory are coming soon.'
                          : 'Integrasi konektor pihak ketiga dan direktori plugin kustom akan segera hadir.'}
                      </div>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                      Coming soon
                    </span>
                  </div>
                </div>
              )}

              {/* TAB 5: SECURITY */}
              {activeTab === 'security' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="pb-4 pt-1">
                    <div
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isDark ? 'bg-[#151722] border-[#25283a]' : 'bg-slate-50/80 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                            style={{ backgroundColor: `${activeAccentHex}20`, color: activeAccentHex }}
                          >
                            <Shield className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={titleCls}>
                                {isEn ? 'Maria Adaptive Cyber Shield' : 'Perisai Siber Adaptif Maria'}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                                  cyberDefenseStatus?.posture === 'lockdown'
                                    ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                    : cyberDefenseStatus?.posture === 'elevated'
                                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                      : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                                }`}
                              >
                                {cyberDefenseStatus?.posture === 'lockdown'
                                  ? isEn ? 'Strict Defense' : 'Pertahanan Ketat'
                                  : cyberDefenseStatus?.posture === 'elevated'
                                    ? isEn ? 'Elevated Alert' : 'Siaga Tinggi'
                                    : isEn ? 'Active & Learning' : 'Aktif & Belajar Otomatis'}
                              </span>
                            </div>
                            <p className={`${descCls} mt-0.5`}>
                              {isEn
                                ? 'Continuously analyzes attack patterns, updates defense rules automatically, and isolates repeat threats.'
                                : 'Menganalisis pola serangan siber secara real-time, memperbarui aturan keamanan otomatis, dan mengisolasi pengganggu berulang.'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void fetchCyberDefenseStatus()}
                          disabled={isLoadingCyberStatus}
                          className={`${actionBtnCls} shrink-0 flex items-center gap-1.5`}
                        >
                          {isLoadingCyberStatus ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>{isEn ? 'Refresh' : 'Perbarui'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#10121b] border-[#222536]' : 'bg-white border-slate-200'}`}>
                          <div className={`text-[10px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isEn ? 'Threats Blocked' : 'Serangan Diblokir'}
                          </div>
                          <div className={`text-sm font-bold mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {cyberDefenseStatus ? cyberDefenseStatus.totalThreatsBlocked : '—'}
                          </div>
                        </div>
                        <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#10121b] border-[#222536]' : 'bg-white border-slate-200'}`}>
                          <div className={`text-[10px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isEn ? 'Auto-Learned Rules' : 'Aturan Dipelajari'}
                          </div>
                          <div className={`text-sm font-bold mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {cyberDefenseStatus ? cyberDefenseStatus.learnedRulesCount : '—'}
                          </div>
                        </div>
                        <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#10121b] border-[#222536]' : 'bg-white border-slate-200'}`}>
                          <div className={`text-[10px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isEn ? 'Active Isolations' : 'Karantina Aktif'}
                          </div>
                          <div className={`text-sm font-bold mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {cyberDefenseStatus ? cyberDefenseStatus.activeQuarantines : '—'}
                          </div>
                        </div>
                        <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#10121b] border-[#222536]' : 'bg-white border-slate-200'}`}>
                          <div className={`text-[10px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isEn ? 'Defense Version' : 'Versi Kebijakan'}
                          </div>
                          <div className={`text-sm font-bold mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {cyberDefenseStatus ? `v${cyberDefenseStatus.policyVersion}` : '—'}
                          </div>
                        </div>
                      </div>

                      {cyberDefenseStatus && (
                        <div className={`text-[11px] flex flex-wrap items-center justify-between gap-2 pt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                          <span>
                            {isEn ? 'Protected vectors:' : 'Lapisan aktif:'}{' '}
                            {isEn
                              ? 'Query & data injection, script tampering, automated scanners, brute-force & traffic floods'
                              : 'Injeksi kueri & skrip berbahaya, pemindai otomatis, brute-force token, & lonjakan trafik'}
                          </span>
                          {cyberDefenseStatus.lastEvolvedAt && (
                            <span>
                              {isEn ? 'Last updated:' : 'Pembaruan terakhir:'}{' '}
                              {new Date(cyberDefenseStatus.lastEvolvedAt).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                      )}

                      {cyberDefenseStatus && cyberDefenseStatus.recentLearnedRules.length > 0 && (
                        <div className={`pt-2 border-t space-y-1.5 ${isDark ? 'border-[#232638]' : 'border-slate-200'}`}>
                          <div className={`text-[10px] font-semibold uppercase tracking-wide ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isEn ? 'Recently Auto-Updated Signatures' : 'Aturan Terbaru Hasil Pembelajaran Otomatis'}
                          </div>
                          <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                            {cyberDefenseStatus.recentLearnedRules.slice(0, 4).map((rule) => (
                              <div
                                key={rule.id}
                                className={`flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg ${
                                  isDark ? 'bg-[#10121b] text-neutral-300' : 'bg-white text-slate-700 border border-slate-200/80'
                                }`}
                              >
                                <span className="truncate font-mono text-[10px]">{rule.pattern}</span>
                                <span className={`shrink-0 text-[10px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                  {rule.hits}x {isEn ? 'blocked' : 'tertangkap'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'DLP Shield' : 'Pelindung Kebocoran Data (DLP)'}</div>
                      <div className={descCls}>{isEn ? 'Mask sensitive tokens & API credentials in outputs.' : 'Samarkan token sensitif dan kredensial pribadi di respons.'}</div>
                    </div>
                    {renderToggle(settings.dlpEnabled !== false, (v) => handleUpdate('dlpEnabled', v), 'DLP Shield')}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Safety Content Filter' : 'Filter Konten Sensitif'}</div>
                      <div className={descCls}>{isEn ? 'Tighten filtering of sensitive topics in responses.' : 'Perketat penyaringan topik sensitif saat pencarian & chat.'}</div>
                    </div>
                    {renderToggle(
                      Boolean(settings.reduceSensitiveContent),
                      (v) => handleUpdate('reduceSensitiveContent', v),
                      'Safety Filter'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Sensitive Action Confirmation' : 'Konfirmasi Tindakan Sensitif'}</div>
                      <div className={descCls}>{isEn ? 'Require security confirmation before permanent actions.' : 'Wajibkan konfirmasi keamanan sebelum eksekusi sensitif.'}</div>
                    </div>
                    {renderToggle(
                      Boolean(settings.sessionLockEnabled),
                      (v) => handleUpdate('sessionLockEnabled', v),
                      'Session Lock'
                    )}
                  </div>

                  <div className="py-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className={titleCls}>{isEn ? 'Two-Factor Security PIN' : 'PIN Keamanan 2FA (6-Digit)'}</div>
                        <div className={descCls}>
                          {settings.securityPin?.length === 6
                            ? isEn
                              ? 'Custom 6-digit PIN is active.'
                              : 'PIN kustom 6-digit sedang aktif.'
                            : isEn
                              ? 'Protect destructive actions with a 6-digit PIN.'
                              : 'Lindungi penghapusan riwayat dengan PIN 6-digit.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPinEditor((s) => !s)}
                        className={actionBtnCls}
                      >
                        {showPinEditor ? (isEn ? 'Close' : 'Tutup') : isEn ? 'Configure' : 'Atur PIN'}
                      </button>
                    </div>

                    {showPinEditor && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={pinDraft}
                          onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder={isEn ? '6-digit numeric PIN' : 'Masukkan 6-digit PIN'}
                          className={`w-44 px-3 py-1.5 border rounded-xl text-xs focus:outline-none ${
                            isDark ? 'bg-[#181a25] border-[#2b2e40] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={handleSavePin}
                          style={{ backgroundColor: activeAccentHex }}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          <Lock className="w-3 h-3" />
                          <span>{isEn ? 'Save PIN' : 'Simpan'}</span>
                        </button>
                        {pinFeedback && (
                          <span style={{ color: activeAccentHex }} className="text-[11px] font-medium">
                            {pinFeedback}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 6: NOTIFICATIONS */}
              {activeTab === 'notifications' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Chat Status Updates' : 'Pembaruan Status Chat'}</div>
                      <div className={descCls}>{isEn ? 'Receive updates on replies and cloud sync status.' : 'Notifikasi progres balasan dan sinkronisasi cloud.'}</div>
                    </div>
                    {renderToggle(
                      settings.notifications?.statusUpdates !== false,
                      (val) =>
                        handleUpdate('notifications', {
                          soundEnabled: settings.notifications?.soundEnabled ?? true,
                          remindersEnabled: settings.notifications?.remindersEnabled ?? true,
                          inAppNotifications: settings.notifications?.inAppNotifications ?? true,
                          statusUpdates: val,
                        }),
                      'Chat Status Updates'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Reminders & Schedule' : 'Pengingat & Agenda'}</div>
                      <div className={descCls}>{isEn ? 'Get notified about active reminders & tasks.' : 'Pengingat otomatis untuk jadwal dan catatan aktif.'}</div>
                    </div>
                    {renderToggle(
                      settings.notifications?.remindersEnabled !== false,
                      (val) =>
                        handleUpdate('notifications', {
                          soundEnabled: settings.notifications?.soundEnabled ?? true,
                          statusUpdates: settings.notifications?.statusUpdates ?? true,
                          inAppNotifications: settings.notifications?.inAppNotifications ?? true,
                          remindersEnabled: val,
                        }),
                      'Reminders'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Notification Sound' : 'Efek Suara Notifikasi'}</div>
                      <div className={descCls}>{isEn ? 'Play subtle audio cues for notifications.' : 'Putar efek suara lembut saat ada pemberitahuan.'}</div>
                    </div>
                    {renderToggle(
                      settings.notifications?.soundEnabled !== false,
                      (val) =>
                        handleUpdate('notifications', {
                          statusUpdates: settings.notifications?.statusUpdates ?? true,
                          remindersEnabled: settings.notifications?.remindersEnabled ?? true,
                          inAppNotifications: settings.notifications?.inAppNotifications ?? true,
                          soundEnabled: val,
                        }),
                      'Notification Sound'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'In-App Alerts' : 'Notifikasi Dalam Aplikasi'}</div>
                      <div className={descCls}>{isEn ? 'Display subtle toast notifications while chatting.' : 'Tampilkan banner toast ringkas di dalam ruang chat.'}</div>
                    </div>
                    {renderToggle(
                      settings.notifications?.inAppNotifications !== false,
                      (val) =>
                        handleUpdate('notifications', {
                          soundEnabled: settings.notifications?.soundEnabled ?? true,
                          statusUpdates: settings.notifications?.statusUpdates ?? true,
                          remindersEnabled: settings.notifications?.remindersEnabled ?? true,
                          inAppNotifications: val,
                        }),
                      'In-App Alerts'
                    )}
                  </div>
                </div>
              )}

              {/* TAB 7: VOICE */}
              {activeTab === 'voice' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Voice Mode (Auto TTS)' : 'Respon Suara Otomatis (TTS)'}</div>
                      <div className={descCls}>{isEn ? 'Read Maria replies aloud automatically in chat.' : 'Bacakan balasan Maria dengan suara AI secara otomatis.'}</div>
                    </div>
                    {renderToggle(
                      Boolean(settings.voiceEnabled),
                      (val) => {
                        speechService.unlockAudio();
                        handleUpdate('voiceEnabled', val);
                      },
                      'Voice Mode'
                    )}
                  </div>

                  <div className="py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className={titleCls}>{isEn ? 'Voice Persona' : 'Karakter Suara AI'}</div>
                        <div className={descCls}>{isEn ? 'Choose gender & character voice (Gemini 3.8 TTS).' : 'Pilih karakter suara AI dari 6 persona tersedia.'}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={settings.voicePersona || 'wanita'}
                          onChange={(e) => {
                            const selected = VOICE_PERSONAS.find((p) => p.id === e.target.value);
                            handleUpdate({
                              voicePersona: e.target.value as any,
                              ...(selected ? { geminiVoice: selected.geminiVoice } : {}),
                            });
                          }}
                          className={selectCls}
                        >
                          {VOICE_PERSONAS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {isEn ? EN_PERSONA_MAP[p.id]?.label || `${p.name} (${p.label})` : `${p.name} (${p.label})`}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            speechService.unlockAudio();
                            if (speechState.isSpeaking && speechState.activeMessageId === 'settings_test') {
                              speechService.stopSpeaking();
                            } else {
                              const sample = isEn
                                ? EN_PERSONA_MAP[activePersonaObj.id]?.sampleText || `Hello! I'm ${activePersonaObj.name}.`
                                : activePersonaObj.sampleText;
                              speechService.speak(sample, {
                                messageId: 'settings_test',
                                speed: settings.speechSpeed || '1x',
                                voiceName: settings.geminiVoice || activePersonaObj.geminiVoice,
                                personaId: activePersonaObj.id,
                                ttsModel: settings.ttsModel || 'gemini-3.8-flash-lite-tts',
                              });
                            }
                          }}
                          className={`${actionBtnCls} inline-flex items-center gap-1`}
                        >
                          {speechState.isLoading && speechState.activeMessageId === 'settings_test' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : speechState.isSpeaking && speechState.activeMessageId === 'settings_test' ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" style={{ color: activeAccentHex }} />
                          )}
                          <span>{speechState.isSpeaking && speechState.activeMessageId === 'settings_test' ? (isEn ? 'Stop' : 'Stop') : isEn ? 'Test' : 'Tes'}</span>
                        </button>
                      </div>
                    </div>
                    {speechState.error && (
                      <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        {speechState.error}
                      </p>
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Vocal Timbre' : 'Timbre Vokal'}</div>
                      <div className={descCls}>{isEn ? 'Fine-tune Gemini AI Engine vocal tone.' : 'Sesuaikan karakter vokal pada mesin suara.'}</div>
                    </div>
                    <select
                      value={settings.geminiVoice || 'Aoede'}
                      onChange={(e) => handleUpdate('geminiVoice', e.target.value as any)}
                      className={selectCls}
                    >
                      {VOICE_TIMBRES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {isEn ? v.labelEn : v.labelId}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Voice Language' : 'Bahasa Pengenalan Suara'}</div>
                      <div className={descCls}>{isEn ? 'Set speech-to-text dictation language.' : 'Bahasa dikte suara saat menggunakan mikrofon.'}</div>
                    </div>
                    <select
                      value={settings.voiceLanguage || 'auto'}
                      onChange={(e) => handleUpdate('voiceLanguage', e.target.value as any)}
                      className={selectCls}
                    >
                      <option value="auto">{isEn ? 'Auto' : 'Otomatis'}</option>
                      <option value="id-ID">Indonesia</option>
                      <option value="en-US">English</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Speaking Speed' : 'Kecepatan Bicara'}</div>
                      <div className={descCls}>{isEn ? 'Adjust voice playback tempo.' : 'Atur kecepatan pembacaan suara AI.'}</div>
                    </div>
                    <select
                      value={settings.speechSpeed || '1x'}
                      onChange={(e) => handleUpdate('speechSpeed', e.target.value as any)}
                      className={selectCls}
                    >
                      <option value="0.75x">{isEn ? '0.75x (Slow)' : '0.75x (Pelan)'}</option>
                      <option value="1x">{isEn ? '1x (Normal)' : '1x (Normal)'}</option>
                      <option value="1.25x">{isEn ? '1.25x (Fast)' : '1.25x (Cepat)'}</option>
                      <option value="1.5x">{isEn ? '1.5x (Faster)' : '1.5x (Sangat Cepat)'}</option>
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Background Playback' : 'Pemutaran Latar Belakang'}</div>
                      <div className={descCls}>{isEn ? 'Keep voice active when switching views.' : 'Pertahankan suara tetap berjalan saat berpindah tab.'}</div>
                    </div>
                    {renderToggle(
                      Boolean(settings.backgroundVoice),
                      (v) => handleUpdate('backgroundVoice', v),
                      'Background Playback'
                    )}
                  </div>

                  <div className="py-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className={titleCls}>
                          {isEn
                            ? `Pronunciation Dictionary (${(settings.speechDictionary || []).length})`
                            : `Kamus Pengucapan (${(settings.speechDictionary || []).length})`}
                        </div>
                        <div className={descCls}>{isEn ? 'Custom pronunciation rules for special acronyms.' : 'Atur pelafalan khusus untuk istilah atau singkatan.'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDictEditor((s) => !s)}
                        className={`${actionBtnCls} inline-flex items-center gap-1`}
                      >
                        <span>{showDictEditor ? (isEn ? 'Hide' : 'Tutup') : isEn ? 'Manage' : 'Kelola'}</span>
                        {showDictEditor ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {showDictEditor && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                          <input
                            type="text"
                            value={dictTerm}
                            onChange={(e) => setDictTerm(e.target.value)}
                            placeholder={isEn ? 'Term (e.g., API)' : 'Kata asli (misal: API)'}
                            className={`px-3 py-1.5 border rounded-xl text-xs focus:outline-none ${
                              isDark ? 'bg-[#181a25] border-[#2b2e40] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          />
                          <input
                            type="text"
                            value={dictPronunciation}
                            onChange={(e) => setDictPronunciation(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAddDictionaryEntry()}
                            placeholder={isEn ? 'Sounds like (e.g., A-P-I)' : 'Cara baca (misal: E-Pi-Ai)'}
                            className={`px-3 py-1.5 border rounded-xl text-xs focus:outline-none ${
                              isDark ? 'bg-[#181a25] border-[#2b2e40] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleAddDictionaryEntry}
                            style={{ backgroundColor: activeAccentHex }}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                          >
                            {isEn ? 'Add' : 'Tambah'}
                          </button>
                        </div>

                        {(settings.speechDictionary || []).length > 0 && (
                          <div className={`divide-y rounded-xl border max-h-28 overflow-y-auto ${isDark ? 'border-[#252738] divide-[#212333] bg-[#12141c]' : 'border-slate-200 divide-slate-100 bg-slate-50/70'}`}>
                            {(settings.speechDictionary || []).map((entry) => (
                              <div key={entry.id} className="px-3 py-1.5 flex items-center justify-between text-xs">
                                <span className="truncate">
                                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>{entry.term}</strong>
                                  <span className="mx-1.5 opacity-50">→</span>
                                  <span style={{ color: activeAccentHex }}>{entry.pronunciation || entry.term}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDictionaryEntry(entry.id)}
                                  className="text-neutral-400 hover:text-rose-500 p-0.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 8: DATA & PRIVACY */}
              {activeTab === 'privacy' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Save Conversation History' : 'Simpan Riwayat Percakapan'}</div>
                      <div className={descCls}>{isEn ? 'Sync chats automatically to Cloud Firestore.' : 'Simpan riwayat obrolan secara otomatis ke Cloud Firestore.'}</div>
                    </div>
                    {renderToggle(
                      settings.saveChatHistory !== false,
                      (v) => handleUpdate('saveChatHistory', v),
                      'Save History'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Temporary Chat Mode' : 'Mode Obrolan Sementara'}</div>
                      <div className={descCls}>{isEn ? 'Do not save new chats to history or permanent memory.' : 'Chat baru tidak akan dicatat ke riwayat cloud maupun memori.'}</div>
                    </div>
                    {renderToggle(
                      Boolean(settings.temporaryChat),
                      (v) => handleUpdate('temporaryChat', v),
                      'Temporary Chat'
                    )}
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>
                        {isEn ? `Local Storage (${storageStats.totalLabel})` : `Penyimpanan Lokal (${storageStats.totalLabel})`}
                      </div>
                      <div className={descCls}>
                        {cacheNotice ||
                          (isEn
                            ? `Settings: ${storageStats.settingsLabel} • Memory: ${storageStats.memoryLabel} • Cache: ${storageStats.otherLabel}`
                            : `Setelan: ${storageStats.settingsLabel} • Memori: ${storageStats.memoryLabel} • Cache: ${storageStats.otherLabel}`)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveTab('storage')}
                        className={actionBtnCls}
                      >
                        {isEn ? 'Open Storage' : 'Buka Storage'}
                      </button>
                      <button type="button" onClick={handleClearCache} className={actionBtnCls}>
                        {isEn ? 'Clear Cache' : 'Bersihkan'}
                      </button>
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>{isEn ? 'Export Account Data' : 'Ekspor Data Pengguna (JSON)'}</div>
                      <div className={descCls}>{isEn ? 'Download settings, memories & conversation backup.' : 'Unduh salinan pengaturan, memori, dan daftar obrolan.'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportData}
                      className={`${actionBtnCls} inline-flex items-center gap-1.5`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Export' : 'Ekspor'}</span>
                    </button>
                  </div>

                  {onOpenCookiePreferences && (
                    <div className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className={titleCls}>{isEn ? 'Cookie & Privacy Choices' : 'Preferensi Cookie & Privasi'}</div>
                        <div className={descCls}>
                          {isEn
                            ? 'Manage functional and audio-performance cookie categories anytime.'
                            : 'Kelola kategori cookie fungsional dan kinerja audio kapan saja.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenCookiePreferences();
                        }}
                        className={actionBtnCls}
                      >
                        {isEn ? 'Manage Cookies' : 'Atur Cookie'}
                      </button>
                    </div>
                  )}

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-rose-500">
                        {isEn ? 'Delete All Chat History' : 'Hapus Seluruh Riwayat Chat'}
                      </div>
                      <div className={descCls}>{isEn ? 'Requires 2FA PIN before permanent cloud deletion.' : 'Memerlukan otentikasi 2FA sebelum dihapus permanen.'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onClearHistoryRequest();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Delete' : 'Hapus'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 8B: STORAGE (OVERVIEW -> 3-COL GRID BROWSER FOR DOCS, IMAGES, VIDEOS & MEMORY) */}
              {activeTab === 'storage' && (() => {
                const STORAGE_QUOTA_BYTES = 512 * 1024 * 1024; // 512 MB app storage quota
                const totalUsedBytes =
                  storageStats.memoryBytes + storageMediaTotals.totalMediaBytes;
                const usedPct = Math.min(
                  100,
                  Math.max(totalUsedBytes > 0 ? 1.5 : 0, (totalUsedBytes / STORAGE_QUOTA_BYTES) * 100)
                );

                const searchLower = storageBrowserSearch.trim().toLowerCase();
                const filteredMedia = unifiedMediaItems.filter((item) => {
                  if (storageBrowserTab === 'document' && item.mediaType !== 'document') return false;
                  if (storageBrowserTab === 'image' && item.mediaType !== 'image') return false;
                  if (storageBrowserTab === 'video' && item.mediaType !== 'video') return false;
                  if (storageBrowserTab === 'memory') return false;
                  if (searchLower) {
                    return (
                      item.name.toLowerCase().includes(searchLower) ||
                      item.sourceLabel.toLowerCase().includes(searchLower) ||
                      item.mimeType.toLowerCase().includes(searchLower)
                    );
                  }
                  return true;
                });

                const filteredMemories =
                  storageBrowserTab === 'document' ||
                  storageBrowserTab === 'image' ||
                  storageBrowserTab === 'video'
                    ? []
                    : memories.filter((mem) => {
                        if (!searchLower) return true;
                        return (
                          mem.text.toLowerCase().includes(searchLower) ||
                          mem.category.toLowerCase().includes(searchLower)
                        );
                      });

                const visibleSelectableKeys = [
                  ...filteredMedia.map((m) => m.id),
                  ...filteredMemories.map((m) => `mem:${m.id}`),
                ];
                const allVisibleSelected =
                  visibleSelectableKeys.length > 0 &&
                  visibleSelectableKeys.every((k) => selectedStorageIds.has(k));

                return (
                  <div className="py-3.5 relative min-h-[380px] flex flex-col">
                    {/* Hidden Inputs for + Upload / Import */}
                    <input
                      ref={memoryFileInputRef}
                      type="file"
                      accept=".json,.txt,application/json,text/plain"
                      onChange={handleImportMemoryFile}
                      className="hidden"
                    />
                    <input
                      ref={documentUploadInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.txt,.md,.markdown,.csv,.json,.xls,.xlsx,.ppt,.pptx,.rtf,.odt,.ods,.odp,.zip,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/*"
                      multiple
                      onChange={handleUploadDocumentsToStorage}
                      className="hidden"
                    />
                    <input
                      ref={mediaUploadInputRef}
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      onChange={handleUploadMediaToStorage}
                      className="hidden"
                    />

                    {storageNotice && (
                      <div
                        className={`mb-3 px-3 py-2 rounded-xl text-xs font-medium border ${
                          isDark
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}
                      >
                        {storageNotice}
                      </div>
                    )}

                    {/* LEVEL 1: PENYIMPANAN OVERVIEW */}
                    {storageViewMode === 'overview' && (
                      <div className="space-y-4">
                        {/* Usage Progress Bar */}
                        <div className="space-y-2.5 px-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-medium tabular-nums ${
                                isDark ? 'text-neutral-200' : 'text-slate-700'
                              }`}
                            >
                              {isEn
                                ? `${formatBytes(totalUsedBytes)} of 512 MB used`
                                : `${formatBytes(totalUsedBytes)} dari 512 MB telah digunakan`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setStorageRefreshTick((t) => t + 1)}
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                isDark
                                  ? 'text-neutral-400 hover:text-white hover:bg-[#1f2233]'
                                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                              title={isEn ? 'Refresh' : 'Segarkan'}
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${isLoadingLocalMedia ? 'animate-spin' : ''}`}
                              />
                            </button>
                          </div>

                          <div
                            className={`h-2 w-full rounded-full overflow-hidden ${
                              isDark ? 'bg-white/12' : 'bg-slate-200'
                            }`}
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isDark ? 'bg-white' : ''
                              }`}
                              style={{
                                width: `${usedPct}%`,
                                ...(!isDark ? { backgroundColor: activeAccentHex } : {}),
                              }}
                            />
                          </div>
                        </div>

                        {/* Category Breakdown Card (File Memory, Dokumen, Gambar, Video) */}
                        <div
                          className={`rounded-2xl border divide-y overflow-hidden ${
                            isDark
                              ? 'bg-[#1a1c25] border-[#292c3c] divide-[#252837]'
                              : 'bg-slate-50/90 border-slate-200 divide-slate-200/80'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setStorageBrowserTab('document');
                              setStorageViewMode('browser');
                            }}
                            className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                              isDark ? 'hover:bg-[#212432]' : 'hover:bg-slate-100/80'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className={`text-[13px] font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Documents (PDF, DOC, etc.)' : 'File Dokumen (PDF, DOC, dll)'}
                              </div>
                              <div className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                {isEn
                                  ? `${storageMediaTotals.documentCount} saved document files`
                                  : `${storageMediaTotals.documentCount} file dokumen tersimpan`}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                                {formatBytes(storageMediaTotals.documentBytes)}
                              </span>
                              <ChevronRight className={`w-4 h-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`} />
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setStorageBrowserTab('memory');
                              setStorageViewMode('browser');
                            }}
                            className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                              isDark ? 'hover:bg-[#212432]' : 'hover:bg-slate-100/80'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className={`text-[13px] font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Memory Files' : 'File Memory'}
                              </div>
                              <div className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                {isEn
                                  ? `${memories.length} memory notes & summary`
                                  : `${memories.length} file catatan memori & ringkasan`}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                                {formatBytes(storageStats.memoryBytes)}
                              </span>
                              <ChevronRight className={`w-4 h-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`} />
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setStorageBrowserTab('image');
                              setStorageViewMode('browser');
                            }}
                            className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                              isDark ? 'hover:bg-[#212432]' : 'hover:bg-slate-100/80'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className={`text-[13px] font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Images' : 'Gambar'}
                              </div>
                              <div className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                {isEn
                                  ? `${storageMediaTotals.imageCount} uploaded & saved images`
                                  : `${storageMediaTotals.imageCount} data upload & pustaka gambar`}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                                {formatBytes(storageMediaTotals.imageBytes)}
                              </span>
                              <ChevronRight className={`w-4 h-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`} />
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setStorageBrowserTab('video');
                              setStorageViewMode('browser');
                            }}
                            className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                              isDark ? 'hover:bg-[#212432]' : 'hover:bg-slate-100/80'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className={`text-[13px] font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Videos' : 'Video'}
                              </div>
                              <div className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                {isEn
                                  ? `${storageMediaTotals.videoCount} uploaded video clips`
                                  : `${storageMediaTotals.videoCount} data upload video`}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                                {formatBytes(storageMediaTotals.videoBytes)}
                              </span>
                              <ChevronRight className={`w-4 h-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`} />
                            </div>
                          </button>
                        </div>

                        {/* Quick Browse All & Cloud Scan Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setStorageBrowserTab('all');
                              setStorageViewMode('browser');
                            }}
                            style={{ backgroundColor: activeAccentHex }}
                            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                          >
                            {isEn
                              ? `Browse All (${memories.length + unifiedMediaItems.length})`
                              : `Lihat Semua Item (${memories.length + unifiedMediaItems.length})`}
                          </button>

                          {user?.uid && conversations.length > 0 && (
                            <button
                              type="button"
                              onClick={handleScanCloudMedia}
                              disabled={isScanningCloudMedia}
                              className={`${actionBtnCls} inline-flex items-center gap-1.5 whitespace-nowrap`}
                            >
                              {isScanningCloudMedia ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Cloud className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isScanningCloudMedia
                                  ? isEn
                                    ? 'Scanning...'
                                    : 'Memindai...'
                                  : hasScannedCloudMedia
                                  ? isEn
                                    ? 'Rescan Cloud'
                                    : 'Pindai Ulang Cloud'
                                  : isEn
                                  ? 'Scan Cloud Chats'
                                  : 'Pindai Cloud Chat'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* LEVEL 2: GRID BROWSER (SEMUA / DOKUMEN / GAMBAR / VIDEO / MEMORY) */}
                    {storageViewMode === 'browser' && (
                      <div className="flex-1 flex flex-col gap-3">
                        {/* Browser Top Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (isStorageSelectMode) {
                                  exitStorageSelectMode();
                                } else {
                                  setStorageViewMode('overview');
                                  setStorageBrowserSearch('');
                                  setShowStoragePlusMenu(false);
                                  setInspectedDocument(null);
                                  setInspectedMemory(null);
                                }
                              }}
                              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
                                isDark
                                  ? 'bg-[#1d202d] text-neutral-200 hover:bg-[#272b3c]'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                              title={isEn ? 'Back' : 'Kembali'}
                            >
                              <ArrowLeft className="w-4 h-4" />
                            </button>
                            <span
                              className={`text-sm font-bold truncate ${
                                isDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {isStorageSelectMode
                                ? selectedStorageIds.size > 0
                                  ? isEn
                                    ? `${selectedStorageIds.size} selected`
                                    : `Pilih item (${selectedStorageIds.size})`
                                  : isEn
                                  ? 'Select items'
                                  : 'Pilih item'
                                : isEn
                                ? 'Storage Browser'
                                : 'Penyimpanan'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isStorageSelectMode ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (allVisibleSelected) {
                                      setSelectedStorageIds(new Set());
                                    } else {
                                      setSelectedStorageIds(new Set(visibleSelectableKeys));
                                    }
                                  }}
                                  className={actionBtnCls}
                                >
                                  {allVisibleSelected
                                    ? isEn
                                      ? 'Unselect'
                                      : 'Batal Semua'
                                    : isEn
                                    ? 'Select All'
                                    : 'Pilih Semua'}
                                </button>
                                <button
                                  type="button"
                                  onClick={exitStorageSelectMode}
                                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                                    isDark
                                      ? 'bg-[#1d202d] text-neutral-200 hover:bg-[#272b3c]'
                                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                  }`}
                                  title={isEn ? 'Cancel' : 'Tutup'}
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </>
                            ) : (
                              <>
                                {user?.uid && conversations.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={handleScanCloudMedia}
                                    disabled={isScanningCloudMedia}
                                    className={`${actionBtnCls} inline-flex items-center gap-1 whitespace-nowrap`}
                                    title={isEn ? 'Scan Cloud Chats' : 'Pindai Cloud Chat'}
                                  >
                                    {isScanningCloudMedia ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Cloud className="w-3.5 h-3.5" />
                                    )}
                                    <span className="hidden sm:inline">
                                      {isEn ? 'Cloud' : 'Cloud'}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsStorageSelectMode(true);
                                    setShowStoragePlusMenu(false);
                                  }}
                                  className={`${actionBtnCls} inline-flex items-center gap-1 whitespace-nowrap`}
                                >
                                  <CheckSquare className="w-3.5 h-3.5" />
                                  <span>{isEn ? 'Select' : 'Pilih'}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Filter Pills: Semua | Dokumen | Gambar | Video | Memory */}
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                          {(
                            [
                              { id: 'all', label: isEn ? 'All' : 'Semua' },
                              { id: 'document', label: isEn ? 'Docs' : 'Dokumen' },
                              { id: 'image', label: isEn ? 'Images' : 'Gambar' },
                              { id: 'video', label: isEn ? 'Videos' : 'Video' },
                              { id: 'memory', label: 'Memory' },
                            ] as const
                          ).map((tOpt) => {
                            const active = storageBrowserTab === tOpt.id;
                            return (
                              <button
                                key={tOpt.id}
                                type="button"
                                onClick={() => setStorageBrowserTab(tOpt.id)}
                                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                  active
                                    ? isDark
                                      ? 'bg-white/15 text-white'
                                      : 'bg-slate-900 text-white'
                                    : isDark
                                    ? 'text-neutral-400 hover:text-white hover:bg-white/5'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                              >
                                {tOpt.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* 3-Column Visual, Document & Memory Grid */}
                        <div className="flex-1 min-h-[210px] max-h-[340px] overflow-y-auto pr-0.5">
                          {isLoadingLocalMedia ? (
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                              {[0, 1, 2, 3, 4, 5].map((i) => (
                                <div
                                  key={i}
                                  className={`aspect-square rounded-2xl animate-pulse ${
                                    isDark ? 'bg-[#1c1e2a]' : 'bg-slate-100'
                                  }`}
                                />
                              ))}
                            </div>
                          ) : filteredMedia.length === 0 && filteredMemories.length === 0 ? (
                            <div
                              className={`py-10 px-4 rounded-2xl border text-center space-y-2 ${
                                isDark
                                  ? 'border-[#252738] bg-[#141620]'
                                  : 'border-slate-200 bg-slate-50/70'
                              }`}
                            >
                              <p
                                className={`text-xs ${
                                  isDark ? 'text-neutral-400' : 'text-slate-500'
                                }`}
                              >
                                {isEn
                                  ? 'No items found in this category.'
                                  : 'Belum ada item pada kategori ini.'}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  storageBrowserTab === 'memory'
                                    ? memoryFileInputRef.current?.click()
                                    : storageBrowserTab === 'document'
                                    ? documentUploadInputRef.current?.click()
                                    : mediaUploadInputRef.current?.click()
                                }
                                className={actionBtnCls}
                              >
                                {storageBrowserTab === 'memory'
                                  ? isEn
                                    ? 'Import Memory File'
                                    : 'Impor File Memory'
                                  : storageBrowserTab === 'document'
                                  ? isEn
                                    ? 'Upload Document (PDF, DOC, etc.)'
                                    : 'Upload Dokumen (PDF, DOC, dll)'
                                  : isEn
                                  ? 'Upload Image / Video'
                                  : 'Upload Gambar / Video'}
                              </button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                              {/* Media & Document Items */}
                              {filteredMedia.map((item) => {
                                const isSelected = selectedStorageIds.has(item.id);
                                const docMeta =
                                  item.mediaType === 'document'
                                    ? getDocumentBadgeMeta(item.name, item.mimeType)
                                    : null;

                                return (
                                  <div
                                    key={item.id}
                                    role="button"
                                    tabIndex={0}
                                    onPointerDown={() => {
                                      if (longPressTimerRef.current) {
                                        window.clearTimeout(longPressTimerRef.current);
                                      }
                                      longPressTimerRef.current = window.setTimeout(() => {
                                        setIsStorageSelectMode(true);
                                        setSelectedStorageIds((prev) => {
                                          const next = new Set(prev);
                                          next.add(item.id);
                                          return next;
                                        });
                                      }, 450);
                                    }}
                                    onPointerUp={() => {
                                      if (longPressTimerRef.current) {
                                        window.clearTimeout(longPressTimerRef.current);
                                        longPressTimerRef.current = null;
                                      }
                                    }}
                                    onPointerCancel={() => {
                                      if (longPressTimerRef.current) {
                                        window.clearTimeout(longPressTimerRef.current);
                                        longPressTimerRef.current = null;
                                      }
                                    }}
                                    onClick={() => {
                                      if (isStorageSelectMode) {
                                        toggleStorageSelection(item.id);
                                      } else if (item.mediaType === 'document') {
                                        openDocumentInspector(item);
                                      } else if (item.previewUrl) {
                                        setLightboxMedia({
                                          url: item.previewUrl,
                                          type: item.mediaType,
                                          name: item.name,
                                          size: item.sizeBytes || undefined,
                                        });
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        if (isStorageSelectMode) {
                                          toggleStorageSelection(item.id);
                                        } else if (item.mediaType === 'document') {
                                          openDocumentInspector(item);
                                        } else if (item.previewUrl) {
                                          setLightboxMedia({
                                            url: item.previewUrl,
                                            type: item.mediaType,
                                            name: item.name,
                                            size: item.sizeBytes || undefined,
                                          });
                                        }
                                      }
                                    }}
                                    style={
                                      isSelected
                                        ? { boxShadow: `0 0 0 2px ${activeAccentHex}` }
                                        : undefined
                                    }
                                    className={`relative aspect-square rounded-2xl overflow-hidden cursor-pointer select-none group border ${
                                      item.mediaType === 'document'
                                        ? isDark
                                          ? 'bg-[#1a1c25] border-[#272a3a] hover:bg-[#202330] p-2.5 flex flex-col justify-between text-left'
                                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100 p-2.5 flex flex-col justify-between text-left'
                                        : isDark
                                        ? 'bg-[#191b25] border-[#26293a]'
                                        : 'bg-slate-100 border-slate-200'
                                    }`}
                                  >
                                    {item.mediaType === 'document' && docMeta ? (
                                      <>
                                        <div className="space-y-1.5 pr-5 min-w-0">
                                          <span
                                            className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[9px] font-bold tracking-wide ${docMeta.badgeCls}`}
                                          >
                                            {docMeta.extLabel}
                                          </span>
                                          <div
                                            className={`text-[11px] font-medium leading-snug line-clamp-2 break-words ${
                                              isDark ? 'text-neutral-100' : 'text-slate-800'
                                            }`}
                                          >
                                            {item.name}
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-1 pt-1">
                                          <span
                                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                              isDark
                                                ? 'bg-white/10 text-neutral-200'
                                                : 'bg-slate-200/80 text-slate-700'
                                            }`}
                                          >
                                            <FileText className="w-3.5 h-3.5" />
                                          </span>
                                          <span
                                            className={`text-[9.5px] font-mono tabular-nums truncate ${
                                              isDark ? 'text-neutral-400' : 'text-slate-500'
                                            }`}
                                          >
                                            {item.sizeLabel}
                                          </span>
                                        </div>
                                      </>
                                    ) : item.previewUrl ? (
                                      item.mediaType === 'video' ? (
                                        <>
                                          <video
                                            src={item.previewUrl}
                                            muted
                                            playsInline
                                            preload="metadata"
                                            className="w-full h-full object-cover"
                                          />
                                          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[9.5px] font-semibold inline-flex items-center gap-1">
                                            <Video className="w-2.5 h-2.5" />
                                            <span>{item.sizeLabel}</span>
                                          </span>
                                        </>
                                      ) : (
                                        <img
                                          src={item.previewUrl}
                                          alt={item.name}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      )
                                    ) : (
                                      <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center gap-1">
                                        {item.mediaType === 'video' ? (
                                          <Video className="w-5 h-5 opacity-60" />
                                        ) : (
                                          <ImageIcon className="w-5 h-5 opacity-60" />
                                        )}
                                        <span className="text-[10px] truncate w-full opacity-70">
                                          {item.name}
                                        </span>
                                      </div>
                                    )}

                                    {/* Selection Checkbox Circle (Top Right) */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!isStorageSelectMode) setIsStorageSelectMode(true);
                                        toggleStorageSelection(item.id);
                                      }}
                                      aria-label={isEn ? 'Select item' : 'Pilih item'}
                                      style={
                                        isSelected
                                          ? { backgroundColor: activeAccentHex, borderColor: activeAccentHex }
                                          : undefined
                                      }
                                      className={`absolute top-2 right-2 w-5 h-5 rounded-full border flex items-center justify-center transition-opacity cursor-pointer ${
                                        isSelected
                                          ? 'text-white opacity-100 shadow-xs'
                                          : isStorageSelectMode
                                          ? item.mediaType === 'document'
                                            ? isDark
                                              ? 'border-white/50 bg-black/30 opacity-100'
                                              : 'border-slate-400 bg-white opacity-100'
                                            : 'border-white/80 bg-black/35 opacity-100'
                                          : item.mediaType === 'document'
                                          ? isDark
                                            ? 'border-white/40 bg-black/25 opacity-0 group-hover:opacity-100'
                                            : 'border-slate-400 bg-white opacity-0 group-hover:opacity-100'
                                          : 'border-white/75 bg-black/30 opacity-0 group-hover:opacity-100'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                    </button>
                                  </div>
                                );
                              })}

                              {/* File Memory Cards */}
                              {filteredMemories.map((mem) => {
                                const keyId = `mem:${mem.id}`;
                                const isSelected = selectedStorageIds.has(keyId);
                                const memSize = new Blob([JSON.stringify(mem)]).size;
                                return (
                                  <div
                                    key={keyId}
                                    role="button"
                                    tabIndex={0}
                                    onPointerDown={() => {
                                      if (longPressTimerRef.current) {
                                        window.clearTimeout(longPressTimerRef.current);
                                      }
                                      longPressTimerRef.current = window.setTimeout(() => {
                                        setIsStorageSelectMode(true);
                                        setSelectedStorageIds((prev) => {
                                          const next = new Set(prev);
                                          next.add(keyId);
                                          return next;
                                        });
                                      }, 450);
                                    }}
                                    onPointerUp={() => {
                                      if (longPressTimerRef.current) {
                                        window.clearTimeout(longPressTimerRef.current);
                                        longPressTimerRef.current = null;
                                      }
                                    }}
                                    onPointerCancel={() => {
                                      if (longPressTimerRef.current) {
                                        window.clearTimeout(longPressTimerRef.current);
                                        longPressTimerRef.current = null;
                                      }
                                    }}
                                    onClick={() => {
                                      if (isStorageSelectMode) {
                                        toggleStorageSelection(keyId);
                                      } else {
                                        setInspectedDocument(null);
                                        setInspectedMemory(mem);
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        if (isStorageSelectMode) {
                                          toggleStorageSelection(keyId);
                                        } else {
                                          setInspectedDocument(null);
                                          setInspectedMemory(mem);
                                        }
                                      }
                                    }}
                                    style={
                                      isSelected
                                        ? { boxShadow: `0 0 0 2px ${activeAccentHex}` }
                                        : undefined
                                    }
                                    className={`relative aspect-square rounded-2xl p-2.5 flex flex-col justify-between text-left cursor-pointer select-none group border ${
                                      isDark
                                        ? 'bg-[#1a1c25] border-[#272a3a] hover:bg-[#202330]'
                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <div className="pr-5 min-w-0 space-y-1">
                                      <span
                                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[9px] font-bold uppercase tracking-wide ${
                                          isDark
                                            ? 'bg-white/10 text-neutral-300 border-white/15'
                                            : 'bg-slate-200/80 text-slate-600 border-slate-300/70'
                                        }`}
                                      >
                                        MEM
                                      </span>
                                      <div
                                        className={`text-[11px] font-medium leading-snug line-clamp-2 break-words ${
                                          isDark ? 'text-neutral-100' : 'text-slate-800'
                                        }`}
                                      >
                                        {mem.text}
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-1 pt-1">
                                      <span
                                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                          isDark
                                            ? 'bg-white/10 text-neutral-200'
                                            : 'bg-slate-200/80 text-slate-700'
                                        }`}
                                      >
                                        <Brain className="w-3.5 h-3.5" />
                                      </span>
                                      <span
                                        className={`text-[9.5px] font-mono tabular-nums truncate ${
                                          isDark ? 'text-neutral-400' : 'text-slate-500'
                                        }`}
                                      >
                                        {formatBytes(memSize)}
                                      </span>
                                    </div>

                                    {/* Selection Checkbox Circle */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!isStorageSelectMode) setIsStorageSelectMode(true);
                                        toggleStorageSelection(keyId);
                                      }}
                                      aria-label={isEn ? 'Select file' : 'Pilih file'}
                                      style={
                                        isSelected
                                          ? { backgroundColor: activeAccentHex, borderColor: activeAccentHex }
                                          : undefined
                                      }
                                      className={`absolute top-2 right-2 w-5 h-5 rounded-full border flex items-center justify-center transition-opacity cursor-pointer ${
                                        isSelected
                                          ? 'text-white opacity-100 shadow-xs'
                                          : isStorageSelectMode
                                          ? isDark
                                            ? 'border-white/50 bg-black/30 opacity-100'
                                            : 'border-slate-400 bg-white opacity-100'
                                          : isDark
                                          ? 'border-white/40 bg-black/25 opacity-0 group-hover:opacity-100'
                                          : 'border-slate-400 bg-white opacity-0 group-hover:opacity-100'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Inspected Document (PDF, DOC, TXT, etc.) Inline Detail Drawer */}
                        {inspectedDocument && (
                          <div
                            className={`p-3 rounded-2xl border space-y-2.5 ${
                              isDark
                                ? 'bg-[#171924] border-[#2b2e40]'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                  {inspectedDocument.name}
                                </div>
                                <div className={`text-[10.5px] tabular-nums mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                  {inspectedDocument.sourceLabel} · {inspectedDocument.sizeLabel} · {inspectedDocument.dateLabel}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectedDocument(null);
                                  setShowDocInlinePreview(false);
                                  setDocInlineText(null);
                                }}
                                className={`p-1 rounded-lg cursor-pointer shrink-0 ${
                                  isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {showDocInlinePreview && (
                              <div
                                className={`rounded-xl border overflow-hidden ${
                                  isDark ? 'border-[#2b2e40] bg-[#10121a]' : 'border-slate-200 bg-white'
                                }`}
                              >
                                {docInlineText ? (
                                  <pre className={`p-2.5 text-[11px] font-mono whitespace-pre-wrap break-words max-h-40 overflow-y-auto ${isDark ? 'text-neutral-200' : 'text-slate-800'}`}>
                                    {docInlineText}
                                  </pre>
                                ) : inspectedDocument.previewUrl &&
                                  (inspectedDocument.mimeType === 'application/pdf' ||
                                    inspectedDocument.name.toLowerCase().endsWith('.pdf')) ? (
                                  <iframe
                                    src={inspectedDocument.previewUrl}
                                    title={inspectedDocument.name}
                                    className="w-full h-48 border-0"
                                  />
                                ) : (
                                  <div className={`p-3 text-[11px] text-center ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                    {isEn
                                      ? 'Inline browser preview is unavailable for this format. Use Download or Chat with Maria to read it.'
                                      : 'Pratinjau langsung browser tidak tersedia untuk format ini. Gunakan Unduh atau kirim ke Chat agar dibaca Maria.'}
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              {(inspectedDocument.previewUrl || docInlineText) && (
                                <button
                                  type="button"
                                  onClick={() => setShowDocInlinePreview((v) => !v)}
                                  className={`${actionBtnCls} inline-flex items-center gap-1`}
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>
                                    {showDocInlinePreview
                                      ? isEn
                                        ? 'Hide Preview'
                                        : 'Tutup Pratinjau'
                                      : isEn
                                      ? 'Preview'
                                      : 'Pratinjau'}
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (triggerDownloadSingleItem(inspectedDocument)) {
                                    showStorageToast(
                                      isEn ? 'Downloading document...' : 'Mengunduh dokumen...'
                                    );
                                  }
                                }}
                                className={`${actionBtnCls} inline-flex items-center gap-1`}
                              >
                                <Download className="w-3 h-3" />
                                <span>{isEn ? 'Download' : 'Unduh'}</span>
                              </button>
                              {onSendStorageItemsToChat && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const targetDoc = inspectedDocument;
                                    setInspectedDocument(null);
                                    onSendStorageItemsToChat({
                                      mediaItems: [
                                        {
                                          name: targetDoc.name,
                                          mediaType: 'document',
                                          mimeType: targetDoc.mimeType,
                                          sizeBytes: targetDoc.sizeBytes,
                                          previewUrl: targetDoc.previewUrl,
                                          localKeys: targetDoc.localKeys,
                                          noteText: targetDoc.noteText,
                                        },
                                      ],
                                      memoryTexts: [],
                                    });
                                  }}
                                  style={{ backgroundColor: activeAccentHex }}
                                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  <span>Chat</span>
                                </button>
                              )}
                              {(inspectedDocument.canDeleteLocal ||
                                inspectedDocument.canDeleteLibrary ||
                                inspectedDocument.canDeleteCloudMsg) && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const docToDel = inspectedDocument;
                                    if (docToDel.localKeys.length > 0) {
                                      await deleteStoredMediaKeys(docToDel.localKeys);
                                    }
                                    if (docToDel.canDeleteLibrary && docToDel.libraryItemId && onDeleteLibraryItem) {
                                      await onDeleteLibraryItem(docToDel.libraryItemId);
                                    } else if (
                                      !docToDel.canDeleteLocal &&
                                      !docToDel.canDeleteLibrary &&
                                      docToDel.canDeleteCloudMsg &&
                                      docToDel.cloudConvId &&
                                      docToDel.cloudMessageId
                                    ) {
                                      await deleteMessage(docToDel.cloudConvId, docToDel.cloudMessageId);
                                      setCloudScannedMedia((prev) =>
                                        prev.filter((cm) => cm.messageId !== docToDel.cloudMessageId)
                                      );
                                    }
                                    setInspectedDocument(null);
                                    setStorageRefreshTick((t) => t + 1);
                                    showStorageToast(isEn ? 'Document deleted.' : 'Dokumen dihapus.');
                                  }}
                                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1 cursor-pointer ml-auto"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{isEn ? 'Delete' : 'Hapus'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Inspected File Memory Inline Detail Drawer */}
                        {inspectedMemory && (
                          <div
                            className={`p-3 rounded-2xl border space-y-2.5 ${
                              isDark
                                ? 'bg-[#171924] border-[#2b2e40]'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className={`text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                  {isEn ? 'Memory File Detail' : 'Detail File Memory'}
                                </div>
                                <div className={`text-[10.5px] tabular-nums ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                                  {inspectedMemory.category} · {inspectedMemory.source === 'auto' ? 'Auto' : 'Manual'} · {formatBytes(new Blob([JSON.stringify(inspectedMemory)]).size)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setInspectedMemory(null)}
                                className={`p-1 rounded-lg cursor-pointer ${
                                  isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-200' : 'text-slate-700'}`}>
                              {inspectedMemory.text}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(inspectedMemory.text).catch(() => {});
                                  showStorageToast(isEn ? 'Copied to clipboard.' : 'Teks memori disalin.');
                                }}
                                className={`${actionBtnCls} inline-flex items-center gap-1`}
                              >
                                <Copy className="w-3 h-3" />
                                <span>{isEn ? 'Copy' : 'Salin'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleExportMemoryFile}
                                className={`${actionBtnCls} inline-flex items-center gap-1`}
                              >
                                <Download className="w-3 h-3" />
                                <span>{isEn ? 'Export JSON' : 'Ekspor JSON'}</span>
                              </button>
                              {onSendStorageItemsToChat && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const txt = `[${inspectedMemory.category}] ${inspectedMemory.text}`;
                                    setInspectedMemory(null);
                                    onSendStorageItemsToChat({ mediaItems: [], memoryTexts: [txt] });
                                  }}
                                  style={{ backgroundColor: activeAccentHex }}
                                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  <span>Chat</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  userMemoryService.removeMemory(inspectedMemory.id);
                                  setInspectedMemory(null);
                                  setStorageRefreshTick((t) => t + 1);
                                  showStorageToast(isEn ? 'Memory entry deleted.' : 'Catatan memori dihapus.');
                                }}
                                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1 cursor-pointer ml-auto"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isEn ? 'Delete' : 'Hapus'}</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* BOTTOM BAR: SELECTION MODE vs BROWSE MODE */}
                        <div className="pt-1 relative">
                          {isStorageSelectMode ? (
                            <div className="flex items-center justify-between gap-2">
                              {/* Left Capsule: Delete + Download */}
                              <div
                                className={`inline-flex items-center gap-1 p-1 rounded-full border ${
                                  isDark
                                    ? 'bg-[#1c1e28] border-[#2d3042]'
                                    : 'bg-slate-100 border-slate-200'
                                }`}
                              >
                                {confirmBatchDelete ? (
                                  <div className="flex items-center gap-1 px-1">
                                    <button
                                      type="button"
                                      onClick={handleBatchDeleteSelected}
                                      className="px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      {isEn
                                        ? `Delete (${selectedStorageIds.size})`
                                        : `Hapus (${selectedStorageIds.size})`}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmBatchDelete(false)}
                                      className={`px-2 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                                        isDark ? 'text-neutral-300' : 'text-slate-600'
                                      }`}
                                    >
                                      {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={selectedStorageIds.size === 0}
                                      onClick={() => setConfirmBatchDelete(true)}
                                      title={isEn ? 'Delete selected' : 'Hapus item dipilih'}
                                      className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40 ${
                                        isDark
                                          ? 'text-neutral-200 hover:bg-rose-500/20 hover:text-rose-400'
                                          : 'text-slate-700 hover:bg-rose-100 hover:text-rose-600'
                                      }`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={selectedStorageIds.size === 0}
                                      onClick={handleBatchDownloadSelected}
                                      title={isEn ? 'Download selected' : 'Unduh item dipilih'}
                                      className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40 ${
                                        isDark
                                          ? 'text-neutral-200 hover:bg-white/10'
                                          : 'text-slate-700 hover:bg-slate-200/80'
                                      }`}
                                    >
                                      <Download className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>

                              {/* Right Capsule: Chat */}
                              <button
                                type="button"
                                disabled={
                                  selectedStorageIds.size === 0 ||
                                  isSendingToChat ||
                                  !onSendStorageItemsToChat
                                }
                                onClick={handleSendSelectedToChat}
                                className={`h-11 px-4 rounded-full border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer disabled:opacity-40 transition-colors ${
                                  isDark
                                    ? 'bg-[#1c1e28] border-[#2d3042] text-white hover:bg-[#252836]'
                                    : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                                }`}
                              >
                                {isSendingToChat ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <MessageSquare className="w-4 h-4" />
                                )}
                                <span>Chat</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              {/* Bottom Search Input */}
                              <div className="relative flex-1">
                                <Search
                                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                                    isDark ? 'text-neutral-400' : 'text-slate-400'
                                  }`}
                                />
                                <input
                                  type="text"
                                  value={storageBrowserSearch}
                                  onChange={(e) => setStorageBrowserSearch(e.target.value)}
                                  placeholder={isEn ? 'Search files...' : 'Cari file...'}
                                  className={`w-full h-10 pl-10 pr-8 rounded-full border text-xs focus:outline-none ${
                                    isDark
                                      ? 'bg-[#1b1d27] border-[#2c2f40] text-white placeholder-neutral-400'
                                      : 'bg-slate-100 border-slate-200 text-slate-900 placeholder-slate-400'
                                  }`}
                                />
                                {storageBrowserSearch && (
                                  <button
                                    type="button"
                                    onClick={() => setStorageBrowserSearch('')}
                                    className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${
                                      isDark
                                        ? 'text-neutral-400 hover:text-white'
                                        : 'text-slate-400 hover:text-slate-700'
                                    }`}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              {/* Bottom + Add Button */}
                              <div className="relative shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setShowStoragePlusMenu((v) => !v)}
                                  title={isEn ? 'Add or import' : 'Tambah atau impor'}
                                  className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                                    isDark
                                      ? 'bg-[#1b1d27] border-[#2c2f40] text-white hover:bg-[#262938]'
                                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                                  }`}
                                >
                                  <Plus className="w-4 h-4" />
                                </button>

                                {showStoragePlusMenu && (
                                  <div
                                    className={`absolute right-0 bottom-12 w-56 rounded-2xl border shadow-2xl p-1.5 z-30 ${
                                      isDark
                                        ? 'bg-[#1a1c26] border-[#2d3042]'
                                        : 'bg-white border-slate-200'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowStoragePlusMenu(false);
                                        documentUploadInputRef.current?.click();
                                      }}
                                      className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                        isDark
                                          ? 'text-neutral-100 hover:bg-[#242736]'
                                          : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <FileText className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {isEn ? 'Upload Document (PDF, DOC)' : 'Upload Dokumen (PDF, DOC, dll)'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowStoragePlusMenu(false);
                                        mediaUploadInputRef.current?.click();
                                      }}
                                      className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                        isDark
                                          ? 'text-neutral-100 hover:bg-[#242736]'
                                          : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {isEn ? 'Upload Image / Video' : 'Upload Image / Video'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowStoragePlusMenu(false);
                                        memoryFileInputRef.current?.click();
                                      }}
                                      className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                        isDark
                                          ? 'text-neutral-100 hover:bg-[#242736]'
                                          : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <Upload className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {isEn ? 'Import File Memory' : 'Impor File Memory'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowStoragePlusMenu(false);
                                        handleExportMemoryFile();
                                      }}
                                      className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                        isDark
                                          ? 'text-neutral-100 hover:bg-[#242736]'
                                          : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <Download className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {isEn ? 'Export Memory JSON' : 'Ekspor Memory JSON'}
                                      </span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 9: ACCOUNT */}
              {activeTab === 'account' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  {user ? (
                    <div className="py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {user.photoURL ? (
                          <img
                            src={user.photoURL}
                            alt="Avatar"
                            className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-300/30"
                          />
                        ) : (
                          <div
                            style={{ backgroundColor: activeAccentHex }}
                            className="w-10 h-10 rounded-xl text-white flex items-center justify-center font-bold text-sm shrink-0"
                          >
                            {(user.displayName || user.email || 'M')[0].toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className={`${titleCls} truncate`}>
                            {user.displayName || (isEn ? 'Maria AI User' : 'Pengguna Maria AI')}
                          </div>
                          <div className={`${descCls} truncate`}>{user.email}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={signOut}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 cursor-pointer shrink-0"
                      >
                        {isEn ? 'Sign Out' : 'Keluar'}
                      </button>
                    </div>
                  ) : (
                    <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className={titleCls}>{isEn ? 'Guest Mode (Local)' : 'Mode Tamu (Lokal)'}</div>
                        <div className={descCls}>{isEn ? 'Sign in with Google to sync history & library to Cloud.' : 'Masuk dengan Google untuk sinkronisasi riwayat & pustaka.'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={signIn}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0 shadow-xs"
                      >
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                        </svg>
                        <span>{isEn ? 'Sign In' : 'Masuk Google'}</span>
                      </button>
                    </div>
                  )}

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className={titleCls}>
                        {isEn ? 'Maria Subscription' : 'Langganan Paket Maria'}
                      </div>
                      <div className={descCls}>
                        {settings.isPlus
                          ? settings.plusPlan === 'ultra' || settings.plusPlan === 'go'
                            ? isEn
                              ? 'Maria Ultra Active (Rp 899k/mo) • Peak Gemini 4 Hydrogen context, zero queue & 1 TB storage.'
                              : 'Maria Ultra Aktif (Rp 899 rb/bln) • Konteks puncak Gemini 4 Hydrogen, bebas antrean & storage 1 TB.'
                            : settings.plusPlan === 'pro'
                              ? isEn
                                ? `Maria Pro ${settings.proMultiplier || 100} Active • High-priority Gemini 4 Hydrogen, extended token budget & up to 500 GB storage.`
                                : `Maria Pro ${settings.proMultiplier || 100} Aktif • Prioritas tinggi Gemini 4 Hydrogen, kapasitas token panjang & storage hingga 500 GB.`
                              : isEn
                                ? 'Maria Plus Active (Rp 69k/mo) • Balanced Gemini 4 Hydrogen, Deep Research, 4K Studio & 50 GB storage.'
                                : 'Maria Plus Aktif (Rp 69 rb/bln) • Gemini 4 Hydrogen seimbang, Deep Research, Studio 4K & storage 50 GB.'
                          : isEn
                            ? 'Free Tier (Rp 0) • Gemini 3.1 Flash Lite token-saver & 512 MB storage. Upgrade to Plus, Pro, or Ultra.'
                            : 'Paket Gratis (Rp 0) • Gemini 3.1 Flash Lite hemat token & storage 512 MB. Tingkatkan ke Plus, Pro, atau Ultra.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPlusModal?.();
                      }}
                      style={!settings.isPlus ? { backgroundColor: activeAccentHex } : undefined}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                        settings.isPlus ? actionBtnCls : 'text-white'
                      }`}
                    >
                      {settings.isPlus ? (isEn ? 'Manage' : 'Kelola') : isEn ? 'Upgrade' : 'Tingkatkan'}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 10: ABOUT */}
              {activeTab === 'about' && (
                <div className={`divide-y ${isDark ? 'divide-[#212333]' : 'divide-slate-100'}`}>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className={titleCls}>{isEn ? 'Application' : 'Aplikasi'}</div>
                      <div className={descCls}>Maria AI Assistant · Version 4.0</div>
                    </div>
                    <span className={`text-xs font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>v4.0</span>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className={titleCls}>{isEn ? 'Developer' : 'Pengembang'}</div>
                      <div className={descCls}>Created by Zan.Dev</div>
                    </div>
                    <Sliders className={`w-4 h-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`} />
                  </div>

                  {(
                    [
                      {
                        label: isEn ? 'Help Center' : 'Pusat Bantuan',
                        desc: isEn ? 'Usage guides and common troubleshooting.' : 'Panduan penggunaan & tanya jawab umum.',
                        path: '/help.html' as LegalDocPath,
                      },
                      {
                        label: isEn ? 'Terms of Service' : 'Ketentuan Layanan',
                        desc: isEn ? 'User agreement and platform guidelines.' : 'Aturan penggunaan layanan Maria AI.',
                        path: '/terms.html' as LegalDocPath,
                      },
                      {
                        label: isEn ? 'Privacy Policy' : 'Kebijakan Privasi',
                        desc: isEn ? 'How your data and chats are handled.' : 'Transparansi pengelolaan data dan percakapan.',
                        path: '/privacy.html' as LegalDocPath,
                      },
                      {
                        label: isEn ? 'Cookie Policy' : 'Kebijakan Cookie',
                        desc: isEn ? 'Local session and zero-ad cookie transparency.' : 'Informasi sesi lokal & bebas cookie iklan.',
                        path: '/cookies.html' as LegalDocPath,
                      },
                    ]
                  ).map((docItem) => (
                    <div key={docItem.path} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className={titleCls}>{docItem.label}</div>
                        <div className={descCls}>{docItem.desc}</div>
                      </div>
                      <a
                        href={getExternalLegalDocUrl(docItem.path)}
                        onClick={(e) => handleExternalLegalDocClick(e, docItem.path)}
                        target="_blank"
                        rel="external noopener noreferrer"
                        className={`${actionBtnCls} inline-flex items-center gap-1`}
                      >
                        <span>{isEn ? 'Open' : 'Buka'}</span>
                        <ExternalLink className="w-3 h-3 opacity-70" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Footer Bar */}
            <div
              className={`px-5 py-3 border-t flex items-center justify-between gap-3 shrink-0 ${
                isDark ? 'border-[#212333] bg-[#13141d]' : 'border-slate-100 bg-slate-50/70'
              }`}
            >
              <span
                className={`text-xs font-medium flex items-center gap-1.5 ${
                  savedSuccess
                    ? 'text-emerald-500'
                    : isDark
                    ? 'text-neutral-400'
                    : 'text-slate-500'
                }`}
              >
                {savedSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Changes saved automatically' : 'Perubahan tersimpan otomatis'}</span>
                  </>
                ) : (
                  <span>{isEn ? 'Synced automatically' : 'Tersimpan otomatis'}</span>
                )}
              </span>

              <button
                type="button"
                onClick={() => {
                  triggerSavedIndicator();
                  onClose();
                }}
                style={{ backgroundColor: activeAccentHex }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer transition-opacity"
              >
                {isEn ? 'Done' : 'Selesai'}
              </button>
            </div>
          </main>
        </div>
      </div>
    </div>
    </>
  );
});
