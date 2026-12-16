// Maria AI User Memory Service
// Allows Maria to remember personal facts, preferences, background, and work details
// Supports instant extraction, AI deep extraction, ranked recall, and Firestore cloud sync.

import { UserMemory, MemorySummarySection } from '../types.ts';

const MEMORY_STORAGE_KEY_PREFIX = 'maria_user_memories';
const DEFAULT_INIT_MEMORY_ID = 'mem_init_2';

type MemoryListener = (memories: UserMemory[]) => void;

export interface MemoryCloudSyncAdapter {
  onUpsert: (memory: UserMemory) => void;
  onDelete: (memoryId: string) => void;
  onClear: () => void;
}

export interface DeepExtractionMemoryCandidate {
  text: string;
  category: UserMemory['category'];
  importance?: number;
  confidence?: number;
  tags?: string[];
  replacesId?: string;
}

export interface MemoryPromptExtraContext {
  userBio?: string;
  responsePreferences?: string;
  memorySummary?: string;
}

function normalizeMemoryTextForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeTags(tags?: string[]): string[] | undefined {
  if (!Array.isArray(tags) || tags.length === 0) return undefined;
  const cleaned = tags
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.trim().toLowerCase().slice(0, 30))
    .slice(0, 8);
  return cleaned.length > 0 ? cleaned : undefined;
}

class UserMemoryService {
  private memories: UserMemory[] = [];
  private listeners: Set<MemoryListener> = new Set();
  private activeUserId: string | null = null;
  private cloudAdapter: MemoryCloudSyncAdapter | null = null;

  constructor() {
    this.loadFromStorage();
  }

  public setCloudSyncAdapter(adapter: MemoryCloudSyncAdapter | null): void {
    this.cloudAdapter = adapter;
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
      const nowIso = new Date().toISOString();
      this.memories = [
        {
          id: DEFAULT_INIT_MEMORY_ID,
          text: 'Menyukai jawaban yang jelas, sopan, to the point, dan terstruktur.',
          category: 'preferences',
          timestamp: nowIso,
          updatedAtIso: nowIso,
          lastMentionedAt: nowIso,
          importance: 3,
          confidence: 0.9,
          reinforcementCount: 1,
          tags: ['gaya-respon'],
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

  /**
   * Merge authoritative cloud snapshot with local memories without triggering cloud write loops.
   * Returns local-only custom memories that have not yet been uploaded to Firestore.
   */
  public mergeFromCloud(cloudMemories: UserMemory[]): {
    merged: UserMemory[];
    localOnlyToPush: UserMemory[];
  } {
    const byId = new Map<string, UserMemory>();
    const cloudNormTexts = new Set<string>();

    for (const cm of cloudMemories) {
      if (!cm?.id || !cm?.text?.trim()) continue;
      byId.set(cm.id, { ...cm });
      cloudNormTexts.add(normalizeMemoryTextForCompare(cm.text));
    }

    const localOnlyToPush: UserMemory[] = [];
    for (const lm of this.memories) {
      if (!lm?.id || !lm?.text?.trim()) continue;
      const norm = normalizeMemoryTextForCompare(lm.text);
      if (!norm) continue;

      if (byId.has(lm.id)) {
        const cm = byId.get(lm.id)!;
        const cloudTime = new Date(cm.updatedAtIso || cm.timestamp || 0).getTime();
        const localTime = new Date(lm.updatedAtIso || lm.timestamp || 0).getTime();
        const maxReinforce = Math.max(cm.reinforcementCount || 1, lm.reinforcementCount || 1);
        byId.set(lm.id, {
          ...(localTime > cloudTime ? lm : cm),
          reinforcementCount: maxReinforce,
        });
        continue;
      }

      // Skip default placeholder when cloud already contains user memories
      if (lm.id === DEFAULT_INIT_MEMORY_ID && cloudMemories.length > 0) {
        continue;
      }

      if (!cloudNormTexts.has(norm)) {
        byId.set(lm.id, { ...lm });
        localOnlyToPush.push({ ...lm });
        cloudNormTexts.add(norm);
      }
    }

    const merged = Array.from(byId.values()).sort((a, b) =>
      String(b.updatedAtIso || b.timestamp || '').localeCompare(
        String(a.updatedAtIso || a.timestamp || '')
      )
    );

    this.memories = merged;
    this.notify();
    return { merged, localOnlyToPush };
  }

  private findNearDuplicate(text: string): UserMemory | undefined {
    const norm = normalizeMemoryTextForCompare(text);
    if (!norm) return undefined;
    return this.memories.find((m) => {
      const existingNorm = normalizeMemoryTextForCompare(m.text);
      if (!existingNorm) return false;
      if (existingNorm === norm) return true;
      if (norm.length >= 16 && existingNorm.length >= 16) {
        return existingNorm.includes(norm) || norm.includes(existingNorm);
      }
      return false;
    });
  }

  public reinforceMemory(id: string, boostImportance?: number): UserMemory | null {
    const idx = this.memories.findIndex((m) => m.id === id);
    if (idx === -1) return null;

    const existing = this.memories[idx];
    const nowIso = new Date().toISOString();
    const updated: UserMemory = {
      ...existing,
      reinforcementCount: Math.min(1000, (existing.reinforcementCount || 1) + 1),
      importance:
        typeof boostImportance === 'number'
          ? Math.min(5, Math.max(existing.importance || 3, Math.round(boostImportance)))
          : existing.importance || 3,
      lastMentionedAt: nowIso,
      updatedAtIso: nowIso,
      timestamp: nowIso,
    };

    const next = [...this.memories];
    next[idx] = updated;
    this.memories = next;
    this.notify();
    this.cloudAdapter?.onUpsert(updated);
    return updated;
  }

  public addMemory(
    text: string,
    category: UserMemory['category'] = 'personal',
    source: 'manual' | 'auto' = 'manual',
    meta?: {
      importance?: number;
      confidence?: number;
      tags?: string[];
    }
  ): UserMemory | null {
    const trimmed = text.trim();
    if (!trimmed) return null;

    const duplicate = this.findNearDuplicate(trimmed);
    if (duplicate) {
      return this.reinforceMemory(duplicate.id, meta?.importance);
    }

    const nowIso = new Date().toISOString();
    const newMem: UserMemory = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      category,
      timestamp: nowIso,
      updatedAtIso: nowIso,
      lastMentionedAt: nowIso,
      importance:
        typeof meta?.importance === 'number'
          ? Math.min(5, Math.max(1, Math.round(meta.importance)))
          : source === 'manual'
          ? 4
          : 3,
      confidence:
        typeof meta?.confidence === 'number'
          ? Math.min(1, Math.max(0.1, meta.confidence))
          : source === 'manual'
          ? 1
          : 0.9,
      reinforcementCount: 1,
      tags: sanitizeTags(meta?.tags),
      source,
    };

    this.memories = [newMem, ...this.memories];
    this.notify();
    this.cloudAdapter?.onUpsert(newMem);
    return newMem;
  }

  public updateMemory(
    id: string,
    text: string,
    category?: UserMemory['category'],
    meta?: {
      importance?: number;
      confidence?: number;
      tags?: string[];
      reinforcementCount?: number;
    }
  ): UserMemory | null {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const nowIso = new Date().toISOString();
    let updatedItem: UserMemory | null = null;

    this.memories = this.memories.map((m) => {
      if (m.id !== id) return m;
      updatedItem = {
        ...m,
        text: trimmed,
        category: category || m.category,
        timestamp: nowIso,
        updatedAtIso: nowIso,
        lastMentionedAt: nowIso,
        ...(typeof meta?.importance === 'number'
          ? { importance: Math.min(5, Math.max(1, Math.round(meta.importance))) }
          : {}),
        ...(typeof meta?.confidence === 'number'
          ? { confidence: Math.min(1, Math.max(0.1, meta.confidence)) }
          : {}),
        ...(meta?.tags ? { tags: sanitizeTags(meta.tags) } : {}),
        ...(typeof meta?.reinforcementCount === 'number'
          ? {
              reinforcementCount: Math.min(
                1000,
                Math.max(1, Math.round(meta.reinforcementCount))
              ),
            }
          : {}),
      };
      return updatedItem;
    });

    if (updatedItem) {
      this.notify();
      this.cloudAdapter?.onUpsert(updatedItem);
    }
    return updatedItem;
  }

  public removeMemory(id: string): void {
    const exists = this.memories.some((m) => m.id === id);
    if (!exists) return;
    this.memories = this.memories.filter((m) => m.id !== id);
    this.notify();
    this.cloudAdapter?.onDelete(id);
  }

  public clearMemories(): void {
    this.memories = [];
    this.notify();
    this.cloudAdapter?.onClear();
  }

  /**
   * Apply structured deep extraction output from AI (/api/memory-extract)
   */
  public applyDeepExtractionResult(result: {
    newMemories?: DeepExtractionMemoryCandidate[];
    reinforceIds?: string[];
  }): { addedCount: number; updatedCount: number; reinforcedCount: number } {
    let addedCount = 0;
    let updatedCount = 0;
    let reinforcedCount = 0;

    if (Array.isArray(result.reinforceIds)) {
      for (const id of result.reinforceIds) {
        if (this.reinforceMemory(id)) {
          reinforcedCount++;
        }
      }
    }

    if (Array.isArray(result.newMemories)) {
      for (const candidate of result.newMemories) {
        const cleanText = String(candidate?.text || '').trim();
        if (cleanText.length < 4) continue;

        if (candidate.replacesId && this.memories.some((m) => m.id === candidate.replacesId)) {
          const prev = this.memories.find((m) => m.id === candidate.replacesId)!;
          const updated = this.updateMemory(candidate.replacesId, cleanText, candidate.category, {
            importance: candidate.importance ?? prev.importance ?? 4,
            confidence: candidate.confidence ?? 0.95,
            tags: candidate.tags ?? prev.tags,
            reinforcementCount: Math.min(1000, (prev.reinforcementCount || 1) + 1),
          });
          if (updated) updatedCount++;
          continue;
        }

        const beforeIds = new Set(this.memories.map((m) => m.id));
        const saved = this.addMemory(cleanText, candidate.category || 'personal', 'auto', {
          importance: candidate.importance,
          confidence: candidate.confidence,
          tags: candidate.tags,
        });
        if (saved) {
          if (beforeIds.has(saved.id)) {
            reinforcedCount++;
          } else {
            addedCount++;
          }
        }
      }
    }

    return { addedCount, updatedCount, reinforcedCount };
  }

  /**
   * Formats ranked memories + profile summary into a rich prompt context for Gemini system instructions
   */
  public getFormattedMemoryPrompt(
    userName?: string,
    extraContext?: MemoryPromptExtraContext
  ): string {
    const hasBio = Boolean(extraContext?.userBio?.trim());
    const hasPref = Boolean(extraContext?.responsePreferences?.trim());
    const hasSummary = Boolean(extraContext?.memorySummary?.trim());

    if (this.memories.length === 0 && !userName?.trim() && !hasBio && !hasPref && !hasSummary) {
      return '';
    }

    const nowMs = Date.now();
    const rankedMemories = [...this.memories]
      .filter((m) => m.text && m.text.trim().length > 0)
      .sort((a, b) => {
        const scoreMem = (m: UserMemory) => {
          const imp = m.importance ?? (m.source === 'manual' ? 4 : 3);
          const reinforce = Math.min(8, m.reinforcementCount ?? 1);
          const ts = new Date(m.lastMentionedAt || m.updatedAtIso || m.timestamp || 0).getTime();
          const ageDays = Number.isFinite(ts) ? Math.max(0, (nowMs - ts) / 86400000) : 30;
          const recencyBonus = Math.max(0, 6 - ageDays * 0.2);
          return imp * 10 + reinforce * 2 + recencyBonus;
        };
        return scoreMem(b) - scoreMem(a);
      })
      .slice(0, 25);

    const sections: string[] = [];

    if (userName?.trim() || hasBio || hasPref) {
      const profileLines: string[] = [];
      if (userName?.trim()) profileLines.push(`- Nama Utama / Akun: ${userName.trim().slice(0, 80)}`);
      if (hasBio) profileLines.push(`- Bio Pengguna: ${extraContext!.userBio!.trim().slice(0, 320)}`);
      if (hasPref) {
        profileLines.push(
          `- Preferensi Gaya & Format Respon: ${extraContext!.responsePreferences!.trim().slice(0, 320)}`
        );
      }
      sections.push(`PROFIL INTI:\n${profileLines.join('\n')}`);
    }

    const categoryMeta: Array<{ key: UserMemory['category']; label: string }> = [
      { key: 'personal', label: 'IDENTITAS & LATAR BELAKANG' },
      { key: 'preferences', label: 'PREFERENSI & KEBIASAAN' },
      { key: 'work', label: 'PEKERJAAN & PROYEK AKTIF' },
      { key: 'goals', label: 'TARGET & RENCANA PENGGUNA' },
      { key: 'other', label: 'CATATAN KONTEKS TAMBAHAN' },
    ];

    for (const meta of categoryMeta) {
      const catItems = rankedMemories.filter((m) => (m.category || 'personal') === meta.key);
      if (catItems.length === 0) continue;
      const lines = catItems.map((m) => {
        const isCore = (m.importance ?? 3) >= 4 || (m.reinforcementCount ?? 1) >= 2;
        const marker = isCore ? '[INTI] ' : '';
        const tagsText =
          Array.isArray(m.tags) && m.tags.length > 0 ? ` (${m.tags.slice(0, 2).join(', ')})` : '';
        return `- ${marker}${m.text.trim().slice(0, 180)}${tagsText}`;
      });
      sections.push(`${meta.label}:\n${lines.join('\n')}`);
    }

    if (hasSummary) {
      sections.push(
        `RINGKASAN PROFIL JANGKA PANJANG:\n${extraContext!.memorySummary!.trim().slice(0, 600)}`
      );
    }

    const combinedSections = sections.join('\n\n').slice(0, 2250);
    return `MEMORI JANGKA PANJANG & PEMAHAMAN MENDALAM TENTANG PENGGUNA:
${combinedSections}

PETUNJUK INGATAN MARIA:
Manfaatkan catatan di atas secara natural agar percakapan personal dan relevan tanpa meminta pengguna mengulang detail dasar.`;
  }

  /**
   * Instant client-side heuristic extraction for immediate responsiveness before background AI finishes.
   */
  public extractFromUserText(userText: string): string[] {
    if (!userText || typeof userText !== 'string') return [];

    const extracted: string[] = [];
    const text = userText.trim();
    if (text.length < 6) return [];

    const tryAdd = (
      fact: string,
      category: UserMemory['category'],
      importance: number,
      tags?: string[]
    ) => {
      const clean = fact.replace(/\s+/g, ' ').trim();
      if (clean.length < 4 || clean.length > 160) return;
      const saved = this.addMemory(clean, category, 'auto', {
        importance,
        confidence: 0.9,
        tags,
      });
      if (saved) extracted.push(clean);
    };

    // 1. Explicit remember commands (ID + EN)
    const explicitRegex =
      /(?:tolong\s+ingat(?:kan)?|ingat\s+ya|inget\s+ya|jangan\s+lupa\s+bahwa|catat\s+bahwa|ingat\s+bahwa|remember\s+that|don'?t\s+forget\s+that)\s+(?:kalo|kalau|bahwa|kalau\s+aku)?\s*([^.!?\n]{5,120})/gi;
    let match;
    while ((match = explicitRegex.exec(text)) !== null) {
      if (match[1]) {
        tryAdd(match[1], 'personal', 5, ['eksplisit']);
      }
    }

    // 2. Name / nickname
    const nameRegex =
      /(?:nama\s+(?:saya|ku|lengkap\s+saya)|panggil\s+(?:saya|aku)|my\s+name\s+is|call\s+me)\s+(?:adalah\s+)?([A-Za-z0-9.\s]{2,40})/i;
    const nameMatch = text.match(nameRegex);
    if (nameMatch?.[1]) {
      const rawName = nameMatch[1].split(/[,\n]/)[0].trim();
      if (rawName.length >= 2) {
        tryAdd(`Nama panggilan: ${rawName}`, 'personal', 5, ['nama']);
      }
    }

    // 3. Domicile / city
    const cityRegex =
      /(?:saya|aku|gw|gue|i)\s+(?:tinggal|berdomisili|asal|asalnya|live|am\s+based)\s+(?:di|dari|in|from)\s+([^.!?\n,]{3,50})/i;
    const cityMatch = text.match(cityRegex);
    if (cityMatch?.[1]) {
      tryAdd(`Domisili / asal: ${cityMatch[1].trim()}`, 'personal', 4, ['domisili']);
    }

    // 4. Work / business / education
    const workRegex =
      /(?:saya\s+bekerja\s+sebagai|profesi\s+saya|pekerjaan\s+saya|usaha\s+saya|saya\s+kuliah\s+di|jurusan\s+saya|i\s+work\s+as)\s+(?:adalah\s+|di\s+)?([^.!?\n]{3,70})/i;
    const workMatch = text.match(workRegex);
    if (workMatch?.[1]) {
      tryAdd(`Pekerjaan / studi: ${workMatch[1].trim()}`, 'work', 4, ['karir']);
    }

    // 5. Active project
    const projectRegex =
      /(?:saya|aku|gue)\s+(?:lagi|sedang)\s+(?:bikin|buat|membangun|mengembangkan|ngerjain)\s+(?:aplikasi|website|web|app|sistem|project|proyek)?\s*([^.!?\n]{4,85})/i;
    const projMatch = text.match(projectRegex);
    if (projMatch?.[1]) {
      tryAdd(`Sedang mengerjakan: ${projMatch[1].trim()}`, 'work', 4, ['proyek']);
    }

    // 6. Likes / Dislikes / Preferences
    const likeRegex =
      /(?:saya|aku|gue)\s+(?:paling\s+|lebih\s+)?suka\s+([^.!?\n]{4,75})/i;
    const likeMatch = text.match(likeRegex);
    if (likeMatch?.[1] && !likeMatch[1].toLowerCase().includes('kamu')) {
      tryAdd(`Menyukai: ${likeMatch[1].trim()}`, 'preferences', 3, ['preferensi']);
    }

    const dislikeRegex =
      /(?:saya|aku|gue)\s+(?:tidak|nggak|gak|kurang)\s+suka\s+([^.!?\n]{4,75})/i;
    const dislikeMatch = text.match(dislikeRegex);
    if (dislikeMatch?.[1]) {
      tryAdd(`Tidak menyukai: ${dislikeMatch[1].trim()}`, 'preferences', 4, ['preferensi']);
    }

    // 7. Goals & learning targets
    const goalRegex =
      /(?:target\s+(?:saya|aku)|tujuan\s+(?:saya|aku)|saya\s+(?:lagi|sedang)\s+belajar|my\s+goal\s+is)\s+(?:adalah\s+)?([^.!?\n]{4,80})/i;
    const goalMatch = text.match(goalRegex);
    if (goalMatch?.[1]) {
      tryAdd(`Target / pembelajaran: ${goalMatch[1].trim()}`, 'goals', 4, ['target']);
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

  const sorted = [...memories].sort(
    (a, b) =>
      (b.importance || 3) * 10 +
      (b.reinforcementCount || 1) -
      ((a.importance || 3) * 10 + (a.reinforcementCount || 1))
  );

  for (const m of sorted) {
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
  const topHighlights = sorted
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
