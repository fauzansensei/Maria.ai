export type MariaTone = "Default" | "Professional" | "Friendly" | "Casual" | "Academic" | "Creative" | "Warm" | "Technical" | "Minimalist";
export type LanguageStyle = "Default" | "Baku" | "Gaul" | "Puitis" | "Teknis" | "Santai";
export type AppTheme = "emerald-green" | "cosmic-purple" | "minimal-dark" | "gold-luxe" | "rose-crimson" | "cyber-cyan" | "classic-blue" | string;

export interface SpeechDictionaryEntry {
  id: string;
  term: string;
  pronunciation?: string;
}

export type AccentColor =
  | 'blue'
  | 'cyan'
  | 'teal'
  | 'emerald'
  | 'indigo'
  | 'purple'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'aurora-velvet'
  | 'royal-gold'
  | 'midnight-prism'
  | 'ruby-velvet'
  | 'emerald-luxe'
  | 'obsidian-platinum';

export interface NotificationPreferences {
  soundEnabled: boolean;
  statusUpdates: boolean;
  remindersEnabled: boolean;
  inAppNotifications?: boolean;
}

export interface WidgetLayout {
  id: string;
  name: string;
  visible: boolean;
  order: number;
}

export type VoicePersonaGender =
  | 'wanita'
  | 'pria'
  | 'anak-perempuan'
  | 'anak-laki'
  | 'remaja-perempuan'
  | 'remaja-laki';

export interface MemorySummarySection {
  title: string;
  body: string;
}

export interface UserSettings {
  username: string;
  tone: MariaTone;
  languageStyle: LanguageStyle;
  regionalLanguage?: string;
  customPrompt: string;
  theme: AppTheme;
  accentColor?: AccentColor;
  darkMode?: boolean;
  fontSize?: "kecil" | "normal" | "besar";
  interfaceAnimations?: boolean;
  dataCollection?: boolean;
  firebaseSync?: boolean;
  language?: "Indonesia" | "English";
  fastAnswers?: boolean;
  webSearchDefault?: boolean;
  homepageSuggestions?: boolean;
  autonomousMode?: boolean;
  personalityWarmth?: boolean;
  personalityEnthusiasm?: boolean;
  personalityStructured?: boolean;
  memorySummary?: string;
  memorySummaryUpdatedAt?: string;
  memorySummarySections?: MemorySummarySection[];
  temporaryChat?: boolean;
  reduceSensitiveContent?: boolean;
  voiceResponses?: boolean;
  speechSpeed?: "0.75x" | "1x" | "1.25x" | "1.5x";
  voiceEngine?: "gemini";
  ttsModel?: "gemini-3.8-flash-lite-tts";
  geminiVoice?: "Kore" | "Aoede" | "Puck" | "Fenrir" | "Zephyr" | "Charon";
  voicePersona?: VoicePersonaGender;
  voiceLanguage?: "auto" | "id-ID" | "en-US";
  backgroundVoice?: boolean;
  speechDictionary?: SpeechDictionaryEntry[];
  saveChatHistory?: boolean;
  enterToSend?: boolean;
  windowsOpen?: boolean;
  memoryEnabled?: boolean;
  autoMemoryExtraction?: boolean;
  userBio?: string;
  responsePreferences?: string;
  widgets?: WidgetLayout[];
  notifications?: NotificationPreferences;
  enabledPlugins?: string[];
  enabledSkillIds?: string[];
  elevenlabsApiKey?: string;
  elevenlabsVoiceId?: string;
  elevenlabsVoiceModel?: string;
  elevenlabsCustomVoiceId?: string;
  voiceEnabled?: boolean;
  safeSearchMode?: "filter" | "blur" | "off";
  twoFactorEnabled?: boolean;
  securityPin?: string;
  sessionLockEnabled?: boolean;
  backupCodes?: string[];
  lastSecurityCheck?: string;
  dlpEnabled?: boolean;
  deepSearch?: boolean;
  isPlus?: boolean;
  plusPlan?: "free" | "plus" | "pro" | "ultra" | "go" | "monthly" | "yearly";
  proMultiplier?: 100 | 200 | 500;
}

export interface MessageFile {
  name: string;
  mimeType: string;
  dataUrl: string;
  size?: number;
  type?: 'image' | 'video' | 'audio' | 'document';
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  isError?: boolean;
  errorCode?: string;
  errorTitle?: string;
  image?: string;
  images?: string[];
  video?: string;
  videos?: string[];
  audio?: string;
  files?: MessageFile[];
  generatedImage?: {
    url: string;
    prompt: string;
    aspectRatio?: string;
  };
  feedback?: "like" | "dislike" | null;
  isEdited?: boolean;
  groundingMetadata?: any;
  responseType?: "informational" | "conversational";
}

export interface PromptStarter {
  id: string;
  title: string;
  desc: string;
  text: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: "info" | "success" | "reminder" | "message";
  timestamp: string;
  read: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: Message[];
  isPinned?: boolean;
  updatedAt?: string;
  userId?: string;
}

export interface UserMemory {
  id: string;
  text: string;
  category: "personal" | "preferences" | "work" | "goals" | "other";
  timestamp: string;
  confidence?: number;
  importance?: number;
  reinforcementCount?: number;
  tags?: string[];
  lastMentionedAt?: string;
  updatedAtIso?: string;
  source?: "manual" | "auto";
}

export type MariaRobotExpression =
  | "neutral"
  | "happy"
  | "curious"
  | "surprised"
  | "celebrating"
  | "explaining"
  | "pointing"
  | "thinking"
  | "calm"
  | "alert"
  | "listening";

export interface LiveVisualNode {
  id: string;
  label: string;
  sublabel?: string;
  role?: "source" | "target" | "shield" | "process";
  status?: "normal" | "warning" | "success";
}

export interface LiveVisualEdge {
  from: string;
  to: string;
  label?: string;
  style?: "normal" | "attack" | "blocked" | "flow";
}

export interface LiveVisualBar {
  label: string;
  value: number;
  maxValue?: number;
  unit?: string;
  tone?: "blue" | "emerald" | "amber" | "rose" | "violet";
}

export interface LiveVisualGraphData {
  fnLabel?: string;
  xMin?: number;
  xMax?: number;
  points: Array<{ x: number; y: number }>;
  highlights?: Array<{ x: number; y: number; label: string }>;
}

export interface LiveVisualStep {
  id: string;
  label: string;
  visualType: "formula" | "calculation" | "nodes" | "bars" | "callout" | "graph";
  mathExpression?: string;
  explanation: string;
  highlightColor?: "blue" | "emerald" | "amber" | "rose" | "violet";
  nodes?: LiveVisualNode[];
  edges?: LiveVisualEdge[];
  bars?: LiveVisualBar[];
  graphData?: LiveVisualGraphData;
}

export interface LiveVisualBoard {
  id: string;
  title: string;
  subtitle?: string;
  category: "math" | "diagram" | "process" | "comparison" | "code" | "chart";
  expression?: MariaRobotExpression;
  formula?: string;
  finalAnswer?: string;
  steps: LiveVisualStep[];
  generatedImageUrl?: string;
  generatedImageCaption?: string;
}

