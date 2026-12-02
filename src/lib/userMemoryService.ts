// Maria AI User Memory Service
// Allows Maria to remember personal facts, preferences, background, and work details
// Supports manual entry, auto-extraction from chat, and persistent local/cloud storage.

import { UserMemory, MemorySummarySection } from '../types.ts';

const MEMORY_STORAGE_KEY_PREFIX = 'maria_user_memories';

type MemoryListener = (memories: UserMemory[]) => void;

class UserMemoryService {
  private memories: UserMemory[] = [];
  private listeners: Set<MemoryListener> = new Set();
  private activeUserId: string | null = null;

  constructor() {
    this.loadFromStorage();
  }

  private getStorageKey(): string {
    return this.activeUserId
      ? `${MEMORY_STORAGE_KEY_PREFIX}_${this.activeUserId}`
      : `${MEMORY_STORAGE_KEY_PREFIX}_guest`;
  }

  public setActiveUser(userId?: string | null): void {
    const normalized = userId?.trim() || null;
    if (this.activeUserId === normalized) return;
    this.activeUserId = normalized;
    this.loadFromStorage();
    const snapshot = [...this.memories];
    this.listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {}
    });
  }

  private loadFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const scopedKey = this.getStorageKey();
      const saved = localStorage.getItem(scopedKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          this.memories = parsed;
          return;
        }
      }
      // Neutral preference default for new users across devices
      this.memories = [
        {
          id: 'mem_init_2',
          text: 'Menyukai jawaban yang jelas, sopan, to the point, dan terstruktur.',
          category: 'preferences',
          timestamp: new Date().toISOString(),
          source: 'auto',
        },
      ];
      this.saveToStorage();
    } catch (e) {
      console.warn('Error loading memories:', e);
    }
  }

  private saveToStorage() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(this.getStorageKey(), JSON.stringify(this.memories));
    } catch {}
  }

  private notify() {
    this.saveToStorage();
    const snapshot = [...this.memories];
    this.listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {}
    });
  }

  public subscribe(listener: MemoryListener): () => void {
    this.listeners.add(listener);
    listener([...this.memories]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getMemories(): UserMemory[] {
    return [...this.memories];
  }

  public addMemory(
    text: string,
    category: UserMemory['category'] = 'personal',
    source: 'manual' | 'auto' = 'manual'
  ): UserMemory | null {
    const trimmed = text.trim();
    if (!trimmed) return null;

    // Check duplicate
    const exists = this.memories.some(
      (m) => m.text.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) return null;

    const newMem: UserMemory = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      category,
      timestamp: new Date().toISOString(),
      source,
    };

    this.memories = [newMem, ...this.memories];
    this.notify();
    return newMem;
  }

  public updateMemory(
    id: string,
    text: string,
    category?: UserMemory['category']
  ): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.memories = this.memories.map((m) =>
      m.id === id
        ? { ...m, text: trimmed, category: category || m.category, timestamp: new Date().toISOString() }
        : m
    );
    this.notify();
  }

  public removeMemory(id: string): void {
    this.memories = this.memories.filter((m) => m.id !== id);
    this.notify();
  }

  public clearMemories(): void {
    this.memories = [];
    this.notify();
  }

  /**
   * Formats all saved memories into a clean prompt context for Gemini system instructions
   */
  public getFormattedMemoryPrompt(userName?: string): string {
    if (this.memories.length === 0 && !userName) {
      return '';
    }

    const lines: string[] = [];
    if (userName && userName.trim()) {
      lines.push(`- Nama Pengguna: ${userName.trim()}`);
    }

    this.memories.forEach((m) => {
      lines.push(`- [${m.category.toUpperCase()}] ${m.text}`);
    });

    return `MEMORI & FAKTA PENTING TENTANG PENGGUNA (YANG ANDA INGAT):
${lines.join('\n')}

PETUNJUK MEMORI:
Gunakan informasi di atas secara natural saat berbincang dengan pengguna. Anda mengingat hal-hal ini tentang mereka, sehingga jika pengguna bertanya tentang identitas mereka atau preferensi yang pernah mereka sebutkan, Anda dapat langsung menjawab dengan akurat dan hangat tanpa perlu mereka ulangi.`;
  }

  /**
   * Intelligently auto-extracts personal facts from user messages
   */
  public extractFromUserText(userText: string): string[] {
    if (!userText || typeof userText !== 'string') return [];

    const extracted: string[] = [];
    const text = userText.trim();

    // Pattern 1: Explicit remember commands ("ingat ya...", "tolong ingat...", "inget...", "jangan lupa...")
    const explicitRegex = /(?:tolong\s+ingat(?:kan)?|ingat\s+ya|inget\s+ya|jangan\s+lupa\s+bahwa|catat\s+bahwa)\s+(?:kalo|kalau|bahwa)?\s*([^.!?\n]{5,100})/gi;
    let match;
    while ((match = explicitRegex.exec(text)) !== null) {
      const fact = match[1]?.trim();
      if (fact && fact.length > 4) {
        this.addMemory(fact, 'personal', 'auto');
        extracted.push(fact);
      }
    }

    // Pattern 2: Name introductions ("nama saya...", "panggil saya...", "namaku...")
    const nameRegex = /(?:nama\s+(?:saya|ku)|panggil\s+(?:saya|aku))\s+(?:adalah\s+)?([A-Za-z0-9\s]{2,40})/i;
    const nameMatch = text.match(nameRegex);
    if (nameMatch && nameMatch[1]) {
      const nameFact = `Nama panggilan: ${nameMatch[1].trim()}`;
      this.addMemory(nameFact, 'personal', 'auto');
      extracted.push(nameFact);
    }

    // Pattern 3: Profession / Hobbies ("saya bekerja sebagai...", "hobi saya...", "saya suka...")
    const workRegex = /(?:saya\s+bekerja\s+sebagai|profesi\s+saya|pekerjaan\s+saya)\s+(?:adalah\s+)?([^.!?\n]{3,60})/i;
    const workMatch = text.match(workRegex);
    if (workMatch && workMatch[1]) {
      const workFact = `Profesi / Pekerjaan: ${workMatch[1].trim()}`;
      this.addMemory(workFact, 'work', 'auto');
      extracted.push(workFact);
    }

    // Pattern 4: Likes / Preferences ("saya suka...", "aku paling suka...")
    const likeRegex = /(?:saya|aku)\s+(?:paling\s+)?suka\s+([^.!?\n]{4,60})/i;
    const likeMatch = text.match(likeRegex);
    if (likeMatch && likeMatch[1] && !likeMatch[1].toLowerCase().includes('kamu')) {
      const prefFact = `Menyukai: ${likeMatch[1].trim()}`;
      this.addMemory(prefFact, 'preferences', 'auto');
      extracted.push(prefFact);
    }

    return extracted;
  }
}

export function buildStructuredMemorySummary(
  memories: UserMemory[],
  userName?: string,
  isEn: boolean = false
): MemorySummarySection[] {
  if (memories.length === 0) {
    return [
      {
        title: 'Overview',
        body: isEn
          ? `${userName ? `Hi ${userName}, ` : ''}Maria AI has not recorded any specific long-term memory notes yet. As you chat or add facts manually, Maria will automatically organize your preferences, projects, and recurring goals here.`
          : `${userName ? `Halo ${userName}, ` : ''}Maria AI belum mencatat detail memori jangka panjang yang spesifik. Seiring percakapan berlangsung atau saat kamu menambahkan catatan baru, Maria akan merangkum profil, preferensi, dan fokus proyekmu di halaman ini.`,
      },
    ];
  }

  const byCat: Record<UserMemory['category'], string[]> = {
    personal: [],
    preferences: [],
    work: [],
    goals: [],
    other: [],
  };

  for (const m of memories) {
    const clean = m.text.trim().replace(/\.*$/, '');
    if (clean) byCat[m.category || 'personal'].push(clean);
  }

  const joinSentences = (items: string[]) =>
    items.map((item) => (item.endsWith('.') ? item : `${item}.`)).join(' ');

  const overviewPieces: string[] = [];
  if (userName?.trim()) {
    overviewPieces.push(
      isEn
        ? `Maria remembers context about ${userName.trim()} to keep responses personal and consistent.`
        : `Maria menyimpan konteks utama mengenai ${userName.trim()} agar setiap jawaban tetap relevan, personal, dan tidak perlu diulang dari awal.`
    );
  }
  const topHighlights = memories
    .slice(0, 4)
    .map((m) => m.text.trim().replace(/\.*$/, ''))
    .join('. ');
  if (topHighlights) {
    overviewPieces.push(`${topHighlights}.`);
  }

  const sections: MemorySummarySection[] = [
    {
      title: 'Overview',
      body: overviewPieces.join(' ').trim(),
    },
  ];

  if (byCat.personal.length > 0) {
    sections.push({
      title: isEn ? 'Profile & Identity' : 'Profil & Identitas',
      body: joinSentences(byCat.personal),
    });
  }
  if (byCat.preferences.length > 0) {
    sections.push({
      title: isEn ? 'Communication & Preferences' : 'Preferensi & Gaya Respon',
      body: joinSentences(byCat.preferences),
    });
  }
  if (byCat.work.length > 0) {
    sections.push({
      title: isEn ? 'Projects & Work' : 'Proyek & Pekerjaan',
      body: joinSentences(byCat.work),
    });
  }
  if (byCat.goals.length > 0) {
    sections.push({
      title: isEn ? 'Goals & Focus' : 'Target & Fokus',
      body: joinSentences(byCat.goals),
    });
  }
  if (byCat.other.length > 0) {
    sections.push({
      title: isEn ? 'Additional Notes' : 'Catatan Tambahan',
      body: joinSentences(byCat.other),
    });
  }

  return sections;
}

export function formatRelativeMemoryTime(iso?: string, isEn: boolean = false): string {
  if (!iso) {
    return isEn ? 'Updated recently' : 'Diperbarui baru saja';
  }
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) {
    return isEn ? 'Updated recently' : 'Diperbarui baru saja';
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) {
    return isEn ? 'Updated just now' : 'Diperbarui baru saja';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isEn ? `Updated ${diffMin}m ago` : `Diperbarui ${diffMin} menit lalu`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return isEn
      ? `Updated ${diffHours} hour${diffHours > 1 ? 's' : ''} ago`
      : `Diperbarui ${diffHours} jam lalu`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return isEn
      ? `Updated ${diffDays} day${diffDays > 1 ? 's' : ''} ago`
      : `Diperbarui ${diffDays} hari lalu`;
  }
  return isEn
    ? `Updated ${new Date(ts).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' })}`
    : `Diperbarui ${new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}`;
}

export const userMemoryService = new UserMemoryService();
