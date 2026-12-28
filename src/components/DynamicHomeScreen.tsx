import React, { useMemo, useState, useCallback } from 'react';
import {
  Briefcase,
  Code2,
  Compass,
  FlaskConical,
  Image as ImageIcon,
  Lightbulb,
  Mail,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
  BookOpen,
  ArrowUpRight,
} from 'lucide-react';
import { AiMode } from '../types/index.ts';
import { MariaLogo } from './MariaLogo.tsx';

export type HomeLayoutVariant = 'centered' | 'grid' | 'editorial';

interface DynamicPromptItem {
  id: string;
  titleId: string;
  titleEn: string;
  descId: string;
  descEn: string;
  promptId: string;
  promptEn: string;
  categoryId: string;
  categoryEn: string;
  mode: AiMode;
  iconKey:
    | 'briefcase'
    | 'code'
    | 'compass'
    | 'flask'
    | 'image'
    | 'lightbulb'
    | 'mail'
    | 'pen'
    | 'search'
    | 'sparkles'
    | 'book';
}

interface HomeHeadlinePack {
  id: string;
  titleId: string;
  titleEn: string;
  subtitleId: string;
  subtitleEn: string;
}

const HEADLINE_PACKS: HomeHeadlinePack[] = [
  {
    id: 'start',
    titleId: 'Dari mana kita harus mulai?',
    titleEn: 'Where should we start?',
    subtitleId: 'Pilih ide cepat atau tulis pertanyaanmu langsung di bawah.',
    subtitleEn: 'Pick a starter idea or type your question below.',
  },
  {
    id: 'explore',
    titleId: 'Apa yang ingin kamu jelajahi?',
    titleEn: 'What would you like to explore?',
    subtitleId: 'Riset mendalam, ide baru, atau rangkuman cepat siap dijalankan.',
    subtitleEn: 'Deep research, fresh ideas, or quick summaries ready to go.',
  },
  {
    id: 'build',
    titleId: 'Mau selesaikan proyek apa hari ini?',
    titleEn: 'What are we building today?',
    subtitleId: 'Dari draf cepat sampai analisis teknis yang terstruktur.',
    subtitleEn: 'From quick drafts to structured technical analysis.',
  },
  {
    id: 'focus',
    titleId: 'Siap mulai obrolan baru?',
    titleEn: 'Ready for a fresh conversation?',
    subtitleId: 'Tampilan beranda berubah setiap sesi agar tetap segar.',
    subtitleEn: 'The home view refreshes each session to stay inspiring.',
  },
  {
    id: 'create',
    titleId: 'Mari rancang sesuatu yang berguna.',
    titleEn: "Let's craft something useful.",
    subtitleId: 'Tulis, hitung, cari fakta terbaru, atau buat konsep visual.',
    subtitleEn: 'Write, analyze, search live facts, or draft visual concepts.',
  },
  {
    id: 'idea',
    titleId: 'Ada ide menarik di pikiranmu?',
    titleEn: 'Got an interesting idea in mind?',
    subtitleId: 'Lempar konsep mentahnya, biar kita rapikan bersama.',
    subtitleEn: 'Share the rough concept and we can shape it together.',
  },
];

const PROMPT_POOL: DynamicPromptItem[] = [
  {
    id: 'email-pro',
    titleId: 'Email Profesional',
    titleEn: 'Professional Email',
    descId: 'Susun balasan kerja yang jelas & sopan',
    descEn: 'Draft clear and polite work replies',
    promptId: 'Bantu saya menulis email tindak lanjut profesional setelah rapat proyek dengan nada sopan dan ringkas.',
    promptEn: 'Help me write a concise, polite professional follow-up email after a project meeting.',
    categoryId: 'Produktivitas',
    categoryEn: 'Productivity',
    mode: 'general',
    iconKey: 'mail',
  },
  {
    id: 'biz-idea',
    titleId: 'Analisis Ide Bisnis',
    titleEn: 'Business Idea Check',
    descId: 'Uji peluang pasar, risiko, dan langkah awal',
    descEn: 'Validate market fit, risks, and first steps',
    promptId: 'Analisis kelebihan, risiko, dan strategi awal untuk ide bisnis minuman kopi susu lokal skala kecil.',
    promptEn: 'Analyze the strengths, risks, and launch plan for a small-batch local coffee business.',
    categoryId: 'Strategi',
    categoryEn: 'Strategy',
    mode: 'thinking',
    iconKey: 'briefcase',
  },
  {
    id: 'grammar-fix',
    titleId: 'Rapikan Tata Bahasa',
    titleEn: 'Polish Writing',
    descId: 'Perbaiki kalimat agar natural & enak dibaca',
    descEn: 'Refine tone and clarity naturally',
    promptId: 'Perbaiki tata bahasa dan alur kalimat teks berikut agar lebih rapi dan profesional tanpa mengubah maknanya: ',
    promptEn: 'Improve the grammar and flow of the following text while keeping its original meaning: ',
    categoryId: 'Bahasa',
    categoryEn: 'Writing',
    mode: 'fast',
    iconKey: 'pen',
  },
  {
    id: 'study-plan',
    titleId: 'Rencana Belajar 7 Hari',
    titleEn: '7-Day Study Plan',
    descId: 'Jadwal ringkas & target harian terukur',
    descEn: 'Focused schedule with daily milestones',
    promptId: 'Buatkan rencana belajar 7 hari untuk memahami dasar TypeScript dan React secara bertahap.',
    promptEn: 'Create a structured 7-day study plan for learning TypeScript and React fundamentals.',
    categoryId: 'Belajar',
    categoryEn: 'Learning',
    mode: 'general',
    iconKey: 'book',
  },
  {
    id: 'debug-code',
    titleId: 'Bedah Bug & Kode',
    titleEn: 'Debug & Refactor',
    descId: 'Cari akar masalah & optimalkan fungsi',
    descEn: 'Trace root causes and simplify logic',
    promptId: 'Bantu saya menganalisis bug performa pada aplikasi web React dan beri saran optimasi yang praktis.',
    promptEn: 'Help me diagnose performance bottlenecks in a React web app with practical optimizations.',
    categoryId: 'Teknis',
    categoryEn: 'Coding',
    mode: 'thinking',
    iconKey: 'code',
  },
  {
    id: 'live-news',
    titleId: 'Ringkas Tren Terbaru',
    titleEn: 'Latest Tech Trends',
    descId: 'Cari fakta terkini langsung dari web',
    descEn: 'Live summaries directly from the web',
    promptId: 'Rangkum perkembangan teknologi AI terbaru minggu ini beserta poin-poin pentingnya.',
    promptEn: 'Summarize this week’s key developments in AI technology with concise takeaways.',
    categoryId: 'Riset Web',
    categoryEn: 'Live Web',
    mode: 'search',
    iconKey: 'search',
  },
  {
    id: 'visual-concept',
    titleId: 'Buat Ilustrasi AI',
    titleEn: 'Create AI Visual',
    descId: 'Rancang gambar dari deskripsi singkat',
    descEn: 'Generate illustrations from a prompt',
    promptId: 'Buatkan saya gambar kucing oranye lucu yang duduk di tepi jendela saat hujan sore bergaya ilustrasi hangat.',
    promptEn: 'Create a warm illustration of a cute orange cat sitting by a rainy afternoon window.',
    categoryId: 'Visual',
    categoryEn: 'Visuals',
    mode: 'image',
    iconKey: 'image',
  },
  {
    id: 'science-explain',
    titleId: 'Jelaskan Konsep Sains',
    titleEn: 'Explain Science',
    descId: 'Pahami teori rumit dengan contoh sederhana',
    descEn: 'Break down complex concepts simply',
    promptId: 'Jelaskan bagaimana baterai lithium-ion bekerja dan kenapa kapasitasnya menurun seiring waktu dengan bahasa sederhana.',
    promptEn: 'Explain how lithium-ion batteries work and why capacity degrades over time in simple terms.',
    categoryId: 'Sains',
    categoryEn: 'Science',
    mode: 'science',
    iconKey: 'flask',
  },
  {
    id: 'trip-plan',
    titleId: 'Rute Liburan Singkat',
    titleEn: 'Weekend Itinerary',
    descId: 'Susun jadwal santai & hemat waktu',
    descEn: 'Balanced weekend plan and local spots',
    promptId: 'Susun itinerary liburan akhir pekan 2 hari yang santai lengkap dengan rekomendasi kuliner lokal.',
    promptEn: 'Plan a relaxed 2-day weekend getaway itinerary including local food recommendations.',
    categoryId: 'Eksplorasi',
    categoryEn: 'Explore',
    mode: 'maps',
    iconKey: 'compass',
  },
  {
    id: 'content-ideas',
    titleId: 'Ide Konten Segar',
    titleEn: 'Fresh Content Ideas',
    descId: 'Hook singkat & konsep video menarik',
    descEn: 'Strong hooks and short-form concepts',
    promptId: 'Berikan 5 ide konten video pendek yang menarik seputar produktivitas harian dan tips teknologi praktis.',
    promptEn: 'Give me 5 engaging short-form video ideas about daily productivity and practical tech tips.',
    categoryId: 'Kreatif',
    categoryEn: 'Creative',
    mode: 'general',
    iconKey: 'lightbulb',
  },
  {
    id: 'quick-summary',
    titleId: 'Ringkasan Cepat',
    titleEn: 'Quick Summary',
    descId: 'Ambil inti dari catatan atau artikel panjang',
    descEn: 'Extract key points from long notes',
    promptId: 'Bantu saya meringkas artikel atau catatan rapat berikut menjadi 5 poin tindakan yang paling penting: ',
    promptEn: 'Summarize the following article or meeting notes into 5 clear action items: ',
    categoryId: 'Ringkas',
    categoryEn: 'Summary',
    mode: 'fast',
    iconKey: 'sparkles',
  },
  {
    id: 'career-prep',
    titleId: 'Latihan Wawancara',
    titleEn: 'Interview Prep',
    descId: 'Simulasi pertanyaan & umpan balik langsung',
    descEn: 'Practice questions with direct feedback',
    promptId: 'Ajukan 5 pertanyaan wawancara kerja paling umum untuk posisi pengembang frontend beserta tips menjawabnya.',
    promptEn: 'Ask 5 common frontend developer interview questions with concise tips for strong answers.',
    categoryId: 'Karier',
    categoryEn: 'Career',
    mode: 'thinking',
    iconKey: 'briefcase',
  },
];

const LAST_VARIANT_KEY = 'maria_last_home_variant';
const LAYOUT_VARIANTS: HomeLayoutVariant[] = ['centered', 'grid', 'editorial'];

function renderStarterIcon(key: DynamicPromptItem['iconKey']) {
  switch (key) {
    case 'mail':
      return Mail;
    case 'briefcase':
      return Briefcase;
    case 'pen':
      return PenLine;
    case 'book':
      return BookOpen;
    case 'code':
      return Code2;
    case 'search':
      return Search;
    case 'image':
      return ImageIcon;
    case 'flask':
      return FlaskConical;
    case 'compass':
      return Compass;
    case 'lightbulb':
      return Lightbulb;
    case 'sparkles':
    default:
      return Sparkles;
  }
}

function getTimeGreeting(isEn: boolean, userName?: string | null): string {
  const hour = new Date().getHours();
  const cleanName = (userName || '').trim().split(/\s+/)[0] || '';
  let base = '';
  if (hour >= 4 && hour < 11) {
    base = isEn ? 'Good morning' : 'Selamat pagi';
  } else if (hour >= 11 && hour < 15) {
    base = isEn ? 'Good afternoon' : 'Selamat siang';
  } else if (hour >= 15 && hour < 18) {
    base = isEn ? 'Good evening' : 'Selamat sore';
  } else {
    base = isEn ? 'Good evening' : 'Selamat malam';
  }
  return cleanName ? `${base}, ${cleanName}` : base;
}

function pickRandomDistinct<T>(items: T[], count: number, seedOffset: number): T[] {
  const copy = [...items];
  // Simple Fisher-Yates shuffle biased with runtime randomness + manual refresh seed
  for (let i = copy.length - 1; i > 0; i--) {
    const rand = Math.abs(Math.sin((seedOffset + 1) * 9301 + i * 49297 + Math.random() * 10000));
    const j = Math.floor((rand - Math.floor(rand)) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function pickNextVariant(previous?: HomeLayoutVariant | null): HomeLayoutVariant {
  const stored =
    previous ||
    (typeof window !== 'undefined'
      ? (window.sessionStorage.getItem(LAST_VARIANT_KEY) as HomeLayoutVariant | null)
      : null);
  const candidates = LAYOUT_VARIANTS.filter((v) => v !== stored);
  const picked = candidates[Math.floor(Math.random() * candidates.length)] || 'centered';
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(LAST_VARIANT_KEY, picked);
    } catch {}
  }
  return picked;
}

export interface DynamicHomeScreenProps {
  isEn: boolean;
  userName?: string | null;
  homepageSuggestions: boolean;
  isLiveActive: boolean;
  activeMode: AiMode;
  webSearchDefault: boolean;
  onSelectPrompt: (prompt: string, mode: AiMode) => void;
}

export const DynamicHomeScreen: React.FC<DynamicHomeScreenProps> = ({
  isEn,
  userName,
  homepageSuggestions,
  isLiveActive,
  onSelectPrompt,
}) => {
  const [seed, setSeed] = useState<number>(() => Math.floor(Math.random() * 100000));
  const [variant, setVariant] = useState<HomeLayoutVariant>(() => pickNextVariant());

  const handleShuffle = useCallback(() => {
    setVariant((prev) => pickNextVariant(prev));
    setSeed((s) => s + 1 + Math.floor(Math.random() * 97));
  }, []);

  const config = useMemo(() => {
    const headline = HEADLINE_PACKS[Math.floor(Math.random() * HEADLINE_PACKS.length)] || HEADLINE_PACKS[0];
    const items = pickRandomDistinct(PROMPT_POOL, 4, seed);
    const greeting = getTimeGreeting(isEn, userName);
    const todayLabel = new Intl.DateTimeFormat(isEn ? 'en-US' : 'id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(new Date());
    return { headline, items, greeting, todayLabel };
  }, [seed, isEn, userName]);

  const title = isEn ? config.headline.titleEn : config.headline.titleId;
  const subtitle = isEn ? config.headline.subtitleEn : config.headline.subtitleId;

  return (
    <div
      key={`${variant}-${seed}`}
      className="flex-1 flex flex-col justify-between min-h-full select-none animate-in fade-in duration-200"
    >
      {/* Subtle Shuffle Action */}
      <div className="max-w-3xl mx-auto w-full px-4 pt-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
          <span>{config.greeting}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{config.todayLabel}</span>
        </div>
        <button
          type="button"
          onClick={handleShuffle}
          title={isEn ? 'Generate new home view' : 'Acak tampilan beranda'}
          aria-label={isEn ? 'Generate new home view' : 'Acak tampilan beranda'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{isEn ? 'Shuffle' : 'Acak'}</span>
        </button>
      </div>

      {/* Hero Section (Adapts per generated layout variant) */}
      {variant === 'grid' ? (
        <div className="flex-1 flex flex-col justify-center max-w-3xl mx-auto w-full px-4 py-4">
          <div className="flex items-center gap-3.5 mb-3">
            <MariaLogo size="sm" glow={false} />
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                {title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {subtitle}
              </p>
            </div>
          </div>

          {homepageSuggestions && !isLiveActive && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
              {config.items.map((item) => {
                const Icon = renderStarterIcon(item.iconKey);
                const itemTitle = isEn ? item.titleEn : item.titleId;
                const itemDesc = isEn ? item.descEn : item.descId;
                const itemPrompt = isEn ? item.promptEn : item.promptId;
                const itemCategory = isEn ? item.categoryEn : item.categoryId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectPrompt(itemPrompt, item.mode)}
                    className="group p-3.5 rounded-2xl border border-slate-200/90 dark:border-white/[0.09] bg-white hover:bg-slate-50 dark:bg-[#14161c] dark:hover:bg-[#1a1d26] text-left transition-colors cursor-pointer flex items-start gap-3"
                  >
                    <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {itemTitle}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug line-clamp-2">
                        {itemDesc}
                      </p>
                      <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
                        {itemCategory}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : variant === 'editorial' ? (
        <div className="flex-1 flex flex-col justify-between max-w-3xl mx-auto w-full px-4 pt-6 pb-4">
          <div className="my-auto py-4">
            <div className="mb-4">
              <MariaLogo size="hero" glow={false} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white max-w-lg [text-wrap:balance] leading-tight">
              {title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md leading-relaxed">
              {subtitle}
            </p>
          </div>

          {homepageSuggestions && !isLiveActive && (
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.08] border-t border-slate-200/80 dark:border-white/[0.08]">
              {config.items.map((item) => {
                const Icon = renderStarterIcon(item.iconKey);
                const itemTitle = isEn ? item.titleEn : item.titleId;
                const itemDesc = isEn ? item.descEn : item.descId;
                const itemPrompt = isEn ? item.promptEn : item.promptId;
                const itemCategory = isEn ? item.categoryEn : item.categoryId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectPrompt(itemPrompt, item.mode)}
                    className="w-full py-3 px-1 flex items-center justify-between gap-3 text-left group hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors" />
                      <div className="min-w-0">
                        <span className="text-[13.5px] font-medium text-slate-800 dark:text-slate-100 block truncate">
                          {itemTitle}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
                          {itemDesc}
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0 hidden sm:inline">
                      {itemCategory}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Centered Classic Evolved */
        <>
          <div className="flex-1 flex flex-col items-center justify-center px-4 pt-3 pb-1">
            <div className="mb-4 sm:mb-5">
              <MariaLogo size="hero" glow={false} />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-center text-[#0f172a] dark:text-white max-w-md [text-wrap:balance]">
              {title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 text-center mt-1.5 max-w-sm leading-relaxed">
              {subtitle}
            </p>
          </div>

          {homepageSuggestions && !isLiveActive && (
            <div className="max-w-3xl mx-auto w-full px-3 sm:px-4 pb-3 sm:pb-5 pt-1 overflow-hidden">
              <div className="flex flex-col items-start gap-2 sm:gap-2.5">
                {config.items.map((item, idx) => {
                  const Icon = renderStarterIcon(item.iconKey);
                  const itemTitle = isEn ? item.titleEn : item.titleId;
                  const itemCategory = isEn ? item.categoryEn : item.categoryId;
                  const itemPrompt = isEn ? item.promptEn : item.promptId;
                  const staggerMs = (config.items.length - 1 - idx) * 20;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectPrompt(itemPrompt, item.mode)}
                      style={{ animationDelay: `${staggerMs}ms` }}
                      className="maria-typewriter-pill inline-flex items-center gap-2 px-1.5 py-1 text-[13.5px] font-medium cursor-pointer text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white transition-colors text-left max-w-full"
                    >
                      <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{itemTitle}</span>
                      <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 shrink-0">
                        · {itemCategory}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
