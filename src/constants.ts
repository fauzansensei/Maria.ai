import { UserSettings, PromptStarter, MariaTone, ChatThread, AccentColor } from "./types.ts";

export const DEFAULT_MOCK_THREADS: ChatThread[] = [
  {
    id: "maria-main",
    title: "Maria",
    isPinned: false,
    messages: [
      {
        id: "mock-m1-a",
        role: "assistant",
        content: "Halo Kak! Saya Maria, asisten AI pribadi Anda. Ada yang bisa saya bantu atau analisis bersama hari ini?",
        timestamp: new Date().toISOString(),
      }
    ]
  }
];

export const DEFAULT_WIDGETS = [
  { id: "quick-stats", name: "Statistik Pesan", visible: true, order: 1 },
  { id: "active-reminders", name: "Pengingat & Agenda", visible: true, order: 2 },
  { id: "prompt-insight", name: "Rekomendasi Topik", visible: true, order: 3 },
  { id: "maria-status", name: "Status Layanan", visible: true, order: 4 },
];

export interface AccentColorOption {
  id: AccentColor;
  label: string;
  hex: string;
  gradient?: string;
  ring: string;
  isPremium?: boolean;
}

export const ACCENT_COLORS: AccentColorOption[] = [
  // Standard (Free) Accent Colors
  { id: 'blue', label: 'Default Blue', hex: '#2563eb', ring: 'ring-blue-500' },
  { id: 'cyan', label: 'Sky Cyan', hex: '#06b6d4', ring: 'ring-cyan-500' },
  { id: 'teal', label: 'Ocean Teal', hex: '#0d9488', ring: 'ring-teal-500' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981', ring: 'ring-emerald-500' },
  { id: 'indigo', label: 'Electric Indigo', hex: '#4f46e5', ring: 'ring-indigo-500' },
  { id: 'purple', label: 'Soft Violet', hex: '#8b5cf6', ring: 'ring-purple-500' },
  { id: 'amber', label: 'Warm Amber', hex: '#d97706', ring: 'ring-amber-500' },
  { id: 'orange', label: 'Sunset Coral', hex: '#ea580c', ring: 'ring-orange-500' },
  { id: 'rose', label: 'Rose Pink', hex: '#f43f5e', ring: 'ring-rose-500' },

  // Flagship Exclusive (Paid / Maria PLUS) Accent Colors
  {
    id: 'aurora-velvet',
    label: 'Aurora Velvet',
    hex: '#7c3aed',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #9333ea 52%, #ec4899 100%)',
    ring: 'ring-purple-500',
    isPremium: true,
  },
  {
    id: 'royal-gold',
    label: 'Royal Champagne',
    hex: '#b45309',
    gradient: 'linear-gradient(135deg, #fbbf24 0%, #d97706 50%, #92400e 100%)',
    ring: 'ring-amber-500',
    isPremium: true,
  },
  {
    id: 'midnight-prism',
    label: 'Midnight Prism',
    hex: '#0369a1',
    gradient: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 52%, #4338ca 100%)',
    ring: 'ring-sky-500',
    isPremium: true,
  },
  {
    id: 'ruby-velvet',
    label: 'Crimson Velvet',
    hex: '#be123c',
    gradient: 'linear-gradient(135deg, #fb7185 0%, #e11d48 52%, #881337 100%)',
    ring: 'ring-rose-500',
    isPremium: true,
  },
  {
    id: 'emerald-luxe',
    label: 'Imperial Jade',
    hex: '#047857',
    gradient: 'linear-gradient(135deg, #34d399 0%, #059669 52%, #064e3b 100%)',
    ring: 'ring-emerald-500',
    isPremium: true,
  },
  {
    id: 'obsidian-platinum',
    label: 'Obsidian Platinum',
    hex: '#334155',
    gradient: 'linear-gradient(135deg, #cbd5e1 0%, #475569 52%, #0f172a 100%)',
    ring: 'ring-slate-500',
    isPremium: true,
  },
];

export function resolveEffectiveAccent(
  accentId?: AccentColor,
  isPlus?: boolean
): AccentColorOption {
  const found = ACCENT_COLORS.find((a) => a.id === (accentId || 'blue'));
  if (!found || (found.isPremium && !isPlus)) {
    return ACCENT_COLORS[0];
  }
  return found;
}

export const MARIA_PLUGINS: Array<{
  id: string;
  name: string;
  category: string;
  description: string;
}> = [
  {
    id: 'google-search',
    name: 'Google Search Grounding',
    category: 'Pencarian Real-time',
    description: 'Penelusuran web aktual & fakta berita terbaru langsung dari Google.',
  },
  {
    id: 'google-maps',
    name: 'Google Maps Explorer',
    category: 'Lokasi & Navigasi',
    description: 'Pencarian tempat, rute perjalanan, dan rekomendasi lokasi terdekat.',
  },
  {
    id: 'image-studio',
    name: 'Studio Gambar AI',
    category: 'Visual & Kreasi',
    description: 'Generasi dan penyuntingan gambar bertenaga Nano Banana & Flux.',
  },
  {
    id: 'science-scout',
    name: 'Science Scout (PubMed / UniProt / PDB)',
    category: 'Riset Ilmiah',
    description: 'Akses langsung ke database jurnal biomedis, protein, dan struktur 3D.',
  },
  {
    id: 'voice-engine',
    name: 'Gemini AI Voice Engine',
    category: 'Audio & TTS',
    description: 'Sintesis suara natural 6 karakter persona & dukungan dikte suara.',
  },
  {
    id: 'canvas-code',
    name: 'Canvas Code & App Launcher',
    category: 'Produktivitas',
    description: 'Editor kode interaktif dan peluncur aplikasi Windows Open.',
  },
];

export const DEFAULT_SETTINGS: UserSettings = {
  username: "User",
  language: "Indonesia",
  tone: "Default",
  languageStyle: "Default",
  regionalLanguage: "",
  customPrompt: "",
  userBio: "",
  responsePreferences: "",
  memoryEnabled: true,
  autoMemoryExtraction: true,
  theme: "classic-blue",
  accentColor: "blue",
  fastAnswers: false,
  webSearchDefault: true,
  homepageSuggestions: true,
  autonomousMode: false,
  personalityWarmth: true,
  personalityEnthusiasm: false,
  personalityStructured: true,
  temporaryChat: false,
  reduceSensitiveContent: false,
  voiceLanguage: "auto",
  backgroundVoice: false,
  speechDictionary: [],
  enabledPlugins: MARIA_PLUGINS.map((p) => p.id),
  enabledSkillIds: [],
  widgets: DEFAULT_WIDGETS,
  notifications: {
    soundEnabled: true,
    statusUpdates: true,
    remindersEnabled: true,
    inAppNotifications: true,
  },
  elevenlabsApiKey: "",
  elevenlabsVoiceId: "EXAVITQu4vr4xnSDxMaL",
  elevenlabsVoiceModel: "eleven_flash_v2_5",
  elevenlabsCustomVoiceId: "",
  voiceEnabled: false,
  voiceResponses: false,
  voiceEngine: "gemini",
  ttsModel: "gemini-3.8-flash-lite-tts",
  geminiVoice: "Aoede",
  voicePersona: "wanita",
  speechSpeed: "1x",
  enterToSend: false,
  saveChatHistory: true,
  dlpEnabled: true,
  twoFactorEnabled: false,
  securityPin: "",
  sessionLockEnabled: false,
  isPlus: false,
  plusPlan: "free",
  proMultiplier: 100,
};

export interface VoicePersonaOption {
  id: "wanita" | "pria" | "anak-perempuan" | "anak-laki" | "remaja-perempuan" | "remaja-laki";
  name: string;
  label: string;
  category: "Dewasa" | "Remaja" | "Anak-anak";
  gender: "Wanita" | "Pria";
  geminiVoice: "Aoede" | "Fenrir" | "Kore" | "Puck" | "Zephyr" | "Charon";
  pitch: number;
  speed: number;
  description: string;
  sampleText: string;
}

export const VOICE_PERSONAS: VoicePersonaOption[] = [
  {
    id: "wanita",
    name: "Maria",
    label: "Wanita Dewasa",
    category: "Dewasa",
    gender: "Wanita",
    geminiVoice: "Aoede",
    pitch: 1.0,
    speed: 1.0,
    description: "Hangat, ramah, anggun, dan ekspresif",
    sampleText: "Halo, saya Maria. Senang sekali bisa membantu Anda hari ini.",
  },
  {
    id: "pria",
    name: "Raka",
    label: "Pria Dewasa",
    category: "Dewasa",
    gender: "Pria",
    geminiVoice: "Fenrir",
    pitch: 0.95,
    speed: 1.0,
    description: "Berwibawa, tenang, mantap, dan terpercaya",
    sampleText: "Halo, saya Raka. Siap membantu analisis dan tugas Anda.",
  },
  {
    id: "remaja-perempuan",
    name: "Sarah",
    label: "Remaja Perempuan",
    category: "Remaja",
    gender: "Wanita",
    geminiVoice: "Kore",
    pitch: 1.08,
    speed: 1.03,
    description: "Ceria, santai, lincah, dan bersahabat",
    sampleText: "Hai! Aku Sarah. Yuk bahas hal seru bareng hari ini!",
  },
  {
    id: "remaja-laki",
    name: "Bima",
    label: "Remaja Laki-laki",
    category: "Remaja",
    gender: "Pria",
    geminiVoice: "Puck",
    pitch: 1.03,
    speed: 1.03,
    description: "Enerjik, dinamis, kasual, dan asyik",
    sampleText: "Halo! Saya Bima. Ada topik menarik apa yang mau kita diskusikan?",
  },
  {
    id: "anak-perempuan",
    name: "Nadia",
    label: "Anak Perempuan",
    category: "Anak-anak",
    gender: "Wanita",
    geminiVoice: "Zephyr",
    pitch: 1.25,
    speed: 1.08,
    description: "Manis, riang, polos, dan ceria",
    sampleText: "Halo kakak! Aku Nadia, yuk kita belajar dan cerita bersama!",
  },
  {
    id: "anak-laki",
    name: "Arka",
    label: "Anak Laki-laki",
    category: "Anak-anak",
    gender: "Pria",
    geminiVoice: "Charon",
    pitch: 1.22,
    speed: 1.08,
    description: "Ceria, lincah, ingin tahu, penuh rasa penasaran",
    sampleText: "Halo! Aku Arka! Aku punya banyak pertanyaan seru buat kakak!",
  },
];

export const PROMPT_STARTERS: PromptStarter[] = [
  {
    id: "starter-1",
    title: "Email Profesional",
    desc: "Tulis email negosiasi cuti atau tanggapan keluhan.",
    text: "Tolong bantu saya menyusun email tanggapan keluhan pelanggan yang profesional, sopan, dan menawarkan solusi penggantian barang.",
  },
  {
    id: "starter-2",
    title: "Analisis Ide Bisnis",
    desc: "Minta pandangan Maria untuk meriset kompetitor.",
    text: "Saya punya ide bisnis kedai kopi ramah lingkungan dengan nol limbah plastik. Tolong berikan analisis SWOT sederhana dan strategi pemasaran digital yang inovatif.",
  },
  {
    id: "starter-3",
    title: "Koreksi Tata Bahasa",
    desc: "Perbaiki tulisan agar rapi, formal, dan meyakinkan.",
    text: "Tolong perbaiki paragraf ini agar terdengar sangat profesional dan meyakinkan untuk ditaruh di portofolio saya: 'Saya sangat suka belajar hal baru dan bisa kerja tim dengan mantap.'",
  },
  {
    id: "starter-4",
    title: "Buat Rencana Belajar",
    desc: "Mendesain jadwal belajar topik baru selama 30 hari.",
    text: "Saya ingin mempelajari dasar-dasar manajemen proyek dan metodologi Agile dalam 30 hari sebagai pemula. Tolong buatkan silabus belajar mingguan yang rapi.",
  },
];

export interface ToneOption {
  value: MariaTone;
  label: string;
  description: string;
  emoji: string;
  badgeColor: string;
}

export const TONE_OPTIONS: ToneOption[] = [
  {
    value: "Default",
    label: "Default",
    description: "Gaya adaptif alami yang menyesuaikan konteks obrolan secara seimbang.",
    emoji: "",
    badgeColor: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    value: "Professional",
    label: "Profesional & Formal",
    description: "Bahasa rapi, sopan, santun, dan sangat terstruktur cocok untuk pekerjaan.",
    emoji: "",
    badgeColor: "bg-blue-50 text-blue-700 border-blue-200",
  },
  {
    value: "Warm",
    label: "Ramah & Hangat",
    description: "Sarat empati, bersahabat, penuh perhatian, dan menenangkan.",
    emoji: "",
    badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
  },
  {
    value: "Creative",
    label: "Kreatif & Berenergi",
    description: "Penuh ide segar, menggunakan analogi unik, ekspresif dan bersemangat.",
    emoji: "",
    badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
  },
  {
    value: "Technical",
    label: "Teknis & Presisi",
    description: "Sangat logis, saintifik, fokus pada data, kode, atau fakta teknis.",
    emoji: "",
    badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    value: "Minimalist",
    label: "Minimalis & Padat",
    description: "Jawaban super ringkas, langsung ke intinya, hemat kata.",
    emoji: "",
    badgeColor: "bg-slate-50 text-slate-700 border-slate-200",
  },
];

export interface ThemeOption {
  value: string;
  name: string;
  primary: string;
  primaryBg: string;
  bgGradient: string;
  isPremium?: boolean;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    value: "classic-blue",
    name: "Classic Blue (Default)",
    primary: "bg-blue-600 text-white hover:bg-blue-700",
    primaryBg: "bg-blue-50 border-blue-100 text-blue-700",
    bgGradient: "from-blue-600 via-sky-600 to-indigo-600",
  },
  {
    value: "emerald-green",
    name: "Emerald Oasis",
    primary: "bg-emerald-600 text-white hover:bg-emerald-700",
    primaryBg: "bg-emerald-50 border-emerald-100 text-emerald-700",
    bgGradient: "from-emerald-600 via-teal-600 to-cyan-600",
  },
  {
    value: "cosmic-purple",
    name: "Cosmic Violet",
    primary: "bg-purple-600 text-white hover:bg-purple-700",
    primaryBg: "bg-purple-50 border-purple-100 text-purple-700",
    bgGradient: "from-purple-600 via-pink-600 to-indigo-600",
  },
  {
    value: "minimal-dark",
    name: "Monochrome Minimalist",
    primary: "bg-slate-900 text-white hover:bg-slate-800",
    primaryBg: "bg-slate-100 border-slate-200 text-slate-800",
    bgGradient: "from-slate-800 via-slate-700 to-slate-900",
  },
];
