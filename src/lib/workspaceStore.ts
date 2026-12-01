export interface NotebookSource {
  id: string;
  title: string;
  content: string;
  type: 'text' | 'file' | 'chat';
  createdAt: string;
}

export interface NotebookItem {
  id: string;
  title: string;
  description: string;
  sources: NotebookSource[];
  notes: string;
  aiSummary?: string;
  updatedAt: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  color: 'blue' | 'emerald' | 'purple' | 'amber' | 'rose' | 'cyan';
  customInstruction: string;
  contextNotes: string;
  updatedAt: string;
}

export type SkillIconKey =
  | 'writing'
  | 'energy'
  | 'perspectives'
  | 'ideas'
  | 'code'
  | 'custom';

export interface SkillItem {
  id: string;
  name: string;
  nameEn?: string;
  category: string;
  description: string;
  descriptionEn?: string;
  promptTemplate: string;
  icon?: SkillIconKey;
  isBuiltIn?: boolean;
}

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  mastered?: boolean;
}

export interface StudySetItem {
  id: string;
  topic: string;
  level: string;
  cards: StudyFlashcard[];
  createdAt: string;
}

export interface AppConnectorItem {
  id: string;
  name: string;
  category: string;
  description: string;
  descriptionEn: string;
  launchQuery: string;
  url?: string;
}

const KEYS = {
  NOTEBOOKS: 'maria_notebooks',
  PROJECTS: 'maria_projects',
  SKILLS: 'maria_custom_skills',
  STUDY_SETS: 'maria_study_sets',
  CONNECTORS: 'maria_connectors',
} as const;

export const DEFAULT_NOTEBOOKS: NotebookItem[] = [
  {
    id: 'nb-welcome',
    title: 'Catatan Riset & Ide Produk',
    description: 'Kumpulan sumber riset, ringkasan dokumen, dan catatan penting.',
    sources: [
      {
        id: 'src-1',
        title: 'Arsitektur Maria AI',
        content:
          'Maria AI mendukung pencarian real-time Google Search, analisis dokumen & video multimodal, serta Studio Gambar AI.',
        type: 'text',
        createdAt: new Date().toISOString(),
      },
    ],
    notes: '• Fokus pada kecepatan UX mobile\n• Sinkronisasi cloud lintas perangkat\n• Fitur Notebook & Study mode terintegrasi',
    aiSummary: '',
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-fullstack',
    name: 'Pengembangan Aplikasi Web',
    description: 'Workspace khusus arsitektur kode React, TypeScript, API & database.',
    color: 'blue',
    customInstruction:
      'Bertindaklah sebagai Senior Full-Stack Engineer. Berikan kode TypeScript/React yang bersih, modular, aman, dan langsung siap pakai beserta penjelasan ringkas.',
    contextNotes: 'Stack utama: React 19, Vite, Tailwind CSS v4, Express, Cloud Firestore.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'proj-content',
    name: 'Konten & Strategi Kreatif',
    description: 'Perencanaan skrip video, copywriting, dan ide kampanye digital.',
    color: 'purple',
    customInstruction:
      'Bertindaklah sebagai Creative Director & Copywriter. Buat hook yang kuat, bahasa yang mengalir alami, persuasif, dan berorientasi audiens.',
    contextNotes: 'Target audiens: kreator digital, developer muda, dan pegiat teknologi.',
    updatedAt: new Date().toISOString(),
  },
];

export const BUILTIN_SKILLS: SkillItem[] = [
  {
    id: 'skill-writing-style',
    name: 'Sesuaikan gaya tulisanmu',
    nameEn: 'Match your writing style',
    category: 'Penulisan',
    description: 'Mempelajari gaya bahasamu dari tulisan nyata di percakapan & catatan',
    descriptionEn: 'Learns your voice from your real writing across chats & notes',
    promptTemplate:
      'Pelajari dan tiru gaya penulisan, pilihan kata, ritme kalimat, serta nada komunikasi alami pengguna dari riwayat pesan. Pastikan setiap draf atau jawaban terdengar autentik seperti tulisan pengguna sendiri.',
    icon: 'writing',
    isBuiltIn: true,
  },
  {
    id: 'skill-focus-energy',
    name: 'Fokuskan energimu',
    nameEn: 'Focus your energy',
    category: 'Produktivitas',
    description: 'Menyelaraskan beban kerja dengan tingkat energimu, bukan sekadar kalender',
    descriptionEn: 'Align your workload with your energy instead of your calendar',
    promptTemplate:
      'Bantu pengguna menyusun prioritas tugas berdasarkan tingkat energi mental, kondisi fokus saat ini, dan dampak terbesar—bukan sekadar jadwal kaku. Sarankan blok kerja mendalam serta jeda pemulihan yang realistis.',
    icon: 'energy',
    isBuiltIn: true,
  },
  {
    id: 'skill-more-perspectives',
    name: 'Dapatkan lebih banyak perspektif',
    nameEn: 'Get more perspectives',
    category: 'Keputusan',
    description: 'Dapatkan 3–5 sudut pandang berbeda sebelum mengambil keputusan',
    descriptionEn: 'Get 3–5 distinct viewpoints before you commit to a decision',
    promptTemplate:
      'Sebelum menyimpulkan keputusan atau rekomendasi, sajikan 3–5 sudut pandang berbeda secara objektif (optimis, kritis/risiko, praktis jangka pendek, strategis jangka panjang, dan sudut pandang pihak terdampak) beserta implikasinya.',
    icon: 'perspectives',
    isBuiltIn: true,
  },
  {
    id: 'skill-fresh-ideas',
    name: 'Hasilkan ide-ide segar',
    nameEn: 'Generate fresh ideas',
    category: 'Kreatif',
    description: 'Ubah konten yang ada menjadi 5 konsep kreatif yang benar-benar baru',
    descriptionEn: 'Turn existing content into 5 entirely new creative concepts',
    promptTemplate:
      'Transformasikan topik atau bahan yang diberikan menjadi 5 konsep kreatif yang benar-benar segar, orisinal, dan berbeda satu sama lain, lengkap dengan sudut eksekusi konkret untuk masing-masing ide.',
    icon: 'ideas',
    isBuiltIn: true,
  },
  {
    id: 'skill-code-architect',
    name: 'Audit kode & logika teknis',
    nameEn: 'Sharpen code & logic',
    category: 'Engineering',
    description: 'Temukan bug, optimalkan performa, dan susun solusi bersih siap pakai',
    descriptionEn: 'Audit edge cases, optimize performance, and propose clean solutions',
    promptTemplate:
      'Bertindaklah sebagai Principal Software Engineer. Analisis bug, bottleneck performa, dan potensi edge case pada kode atau masalah berikut, lalu berikan solusi bersih siap produksi.',
    icon: 'code',
    isBuiltIn: true,
  },
];

export const APP_CONNECTORS: AppConnectorItem[] = [
  {
    id: 'conn-youtube',
    name: 'YouTube',
    category: 'Media & Video',
    description: 'Cari referensi video, ringkas topik tontonan, atau buka YouTube langsung.',
    descriptionEn: 'Search video references, summarize topics, or launch YouTube directly.',
    launchQuery: 'buka youtube',
    url: 'https://www.youtube.com',
  },
  {
    id: 'conn-spotify',
    name: 'Spotify',
    category: 'Musik & Audio',
    description: 'Putar playlist musik fokus belajar/kerja dan rekomendasi lagu via Windows Open.',
    descriptionEn: 'Play focus music playlists and song recommendations via Windows Open.',
    launchQuery: 'putar lagu di spotify',
    url: 'https://open.spotify.com',
  },
  {
    id: 'conn-github',
    name: 'GitHub',
    category: 'Developer',
    description: 'Bantu review repo, buat pesan commit, PR description, dan akses cepat GitHub.',
    descriptionEn: 'Review repos, craft commit messages, PR descriptions, and quick-launch GitHub.',
    launchQuery: 'buka github',
    url: 'https://github.com',
  },
  {
    id: 'conn-drive',
    name: 'Google Drive & Docs',
    category: 'Produktivitas',
    description: 'Draft dokumen terstruktur siap tempel ke Docs atau susun outline presentasi.',
    descriptionEn: 'Draft structured documents ready for Google Docs or slide outlines.',
    launchQuery: 'buka google drive',
    url: 'https://drive.google.com',
  },
  {
    id: 'conn-discord',
    name: 'Discord',
    category: 'Komunitas',
    description: 'Susun pengumuman server, bot command, atau buka aplikasi Discord cepat.',
    descriptionEn: 'Draft server announcements, bot commands, or quick-launch Discord.',
    launchQuery: 'open discord',
    url: 'https://discord.com/app',
  },
  {
    id: 'conn-notion',
    name: 'Notion Workspace',
    category: 'Catatan & Wiki',
    description: 'Ekspor format tabel, database template, dan catatan rapat bergaya Notion.',
    descriptionEn: 'Export table formats, database templates, and Notion-style meeting notes.',
    launchQuery: 'buka notion',
    url: 'https://www.notion.so',
  },
];

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeWorkspace(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  listeners.forEach((fn) => fn());
}

export function loadNotebooks(): NotebookItem[] {
  try {
    const raw = localStorage.getItem(KEYS.NOTEBOOKS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return DEFAULT_NOTEBOOKS;
}

export function saveNotebooks(items: NotebookItem[]) {
  try {
    localStorage.setItem(KEYS.NOTEBOOKS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadProjects(): ProjectItem[] {
  try {
    const raw = localStorage.getItem(KEYS.PROJECTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return DEFAULT_PROJECTS;
}

export function saveProjects(items: ProjectItem[]) {
  try {
    localStorage.setItem(KEYS.PROJECTS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadCustomSkills(): SkillItem[] {
  try {
    const raw = localStorage.getItem(KEYS.SKILLS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveCustomSkills(items: SkillItem[]) {
  try {
    localStorage.setItem(KEYS.SKILLS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadStudySets(): StudySetItem[] {
  try {
    const raw = localStorage.getItem(KEYS.STUDY_SETS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStudySets(items: StudySetItem[]) {
  try {
    localStorage.setItem(KEYS.STUDY_SETS, JSON.stringify(items));
    notify();
  } catch {}
}

export function loadEnabledConnectors(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.CONNECTORS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return ['conn-youtube', 'conn-spotify', 'conn-github'];
}

export function saveEnabledConnectors(ids: string[]) {
  try {
    localStorage.setItem(KEYS.CONNECTORS, JSON.stringify(ids));
    notify();
  } catch {}
}
