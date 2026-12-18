import {
  collection,
  doc,
  getDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  getDocs,
  limit,
  startAfter,
  documentId,
  writeBatch,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import {
  ref as rtdbRef,
  onValue,
  set as rtdbSet,
  serverTimestamp as rtdbServerTimestamp,
} from 'firebase/database';
import { db, rtdb, auth, handleFirestoreError, OperationType } from './firebase.ts';
import { Conversation, Message, AiMode, UserProfile, UserSettings, UserMemory } from '../types/index.ts';
import { LibraryItem, ArchivedMessageSnapshot } from './libraryStore.ts';

// Truncate string cleanly so UTF-8 byte length never exceeds Firestore security rule .size() limits
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
export function truncateUtf8Bytes(input: string, maxBytes: number): string {
  if (!input) return '';
  if (!utf8Encoder || input.length * 4 <= maxBytes) {
    return input.length > maxBytes ? input.slice(0, maxBytes) : input;
  }
  const encoded = utf8Encoder.encode(input);
  if (encoded.length <= maxBytes) return input;
  let end = Math.min(input.length, maxBytes);
  while (end > 0 && utf8Encoder.encode(input.slice(0, end)).length > maxBytes) {
    const excess = utf8Encoder.encode(input.slice(0, end)).length - maxBytes;
    end -= Math.max(1, Math.ceil(excess / 3));
  }
  return input.slice(0, end);
}

export function isValidDocId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

// Generate a URL-safe unique ID
export function generateId(prefix: string = 'doc'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

// Get User Profile & Settings
export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const path = `users/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    return null;
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    if (errMessage.includes('offline') || errMessage.includes('unavailable')) {
      console.warn(`Firestore getUserProfile offline/unavailable for ${path}:`, errMessage);
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

// Update User Profile & Settings
export async function updateUserProfile(
  userId: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'photoURL' | 'theme'>>
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface PaginatedResult<T> {
  items: T[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

function mapConversationDoc(docSnap: QueryDocumentSnapshot<DocumentData>): Conversation | null {
  try {
    const data = docSnap.data();
    return {
      id: docSnap.id,
      userId: data.userId,
      title: data.title || 'Percakapan Tanpa Judul',
      model: data.model || 'gemini-3.5-flash',
      mode: (data.mode as AiMode) || 'general',
      archived: Boolean(data.archived),
      archivedAt: data.archivedAt ?? null,
      createdAt: data.createdAt ?? data.timestamp ?? null,
      updatedAt: data.updatedAt ?? data.createdAt ?? data.timestamp ?? null,
    };
  } catch {
    return null;
  }
}

// Subscribe to User Conversations (bounded page + cursor pagination support)
export function subscribeConversations(
  userId: string,
  onUpdate: (
    conversations: Conversation[],
    meta?: { lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }
  ) => void,
  onError?: (error: any) => void,
  pageSize: number = 30
) {
  const collPath = 'conversations';
  const safePageSize = Math.min(100, Math.max(10, pageSize));
  let active = true;
  let innerUnsub: (() => void) | null = null;

  const mapSnapshot = (snapshot: any): Conversation[] => {
    const convs: Conversation[] = [];
    for (const docSnap of snapshot.docs) {
      const mapped = mapConversationDoc(docSnap);
      if (!mapped || mapped.archived) continue;
      convs.push(mapped);
    }
    return convs.sort(
      (a, b) =>
        getSortableTimestampMs(b.updatedAt ?? b.createdAt) -
        getSortableTimestampMs(a.updatedAt ?? a.createdAt)
    );
  };

  const attachListener = (ordered: boolean) => {
    const q = ordered
      ? query(
          collection(db, collPath),
          where('userId', '==', userId),
          orderBy('updatedAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(safePageSize)
        )
      : query(
          collection(db, collPath),
          where('userId', '==', userId),
          limit(safePageSize)
        );

    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const lastDoc =
          ordered && snapshot.docs.length > 0
            ? (snapshot.docs[snapshot.docs.length - 1] as QueryDocumentSnapshot<DocumentData>)
            : null;
        const hasMore = ordered && snapshot.docs.length >= safePageSize;
        onUpdate(mapSnapshot(snapshot), { lastDoc, hasMore });
      },
      (error) => {
        if (!active) return;
        const errCode = String((error as any)?.code || '').toLowerCase();
        if (ordered && errCode === 'failed-precondition') {
          try {
            innerUnsub?.();
          } catch {}
          attachListener(false);
          return;
        }
        onError?.(error);
        try {
          handleFirestoreError(error, OperationType.LIST, collPath);
        } catch (handledErr) {
          console.warn('Conversation subscription fallback active:', handledErr);
        }
      }
    );
  };

  attachListener(true);

  return () => {
    active = false;
    try {
      innerUnsub?.();
    } catch {}
  };
}

// Fetch next page of older conversations on demand via Firestore cursor
export async function loadMoreConversations(
  userId: string,
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize: number = 30
): Promise<PaginatedResult<Conversation>> {
  const collPath = 'conversations';
  const safePageSize = Math.min(100, Math.max(10, pageSize));
  try {
    const q = query(
      collection(db, collPath),
      where('userId', '==', userId),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursorDoc),
      limit(safePageSize)
    );
    const snap = await getDocs(q);
    const items: Conversation[] = [];
    for (const d of snap.docs) {
      const mapped = mapConversationDoc(d);
      if (mapped && !mapped.archived) items.push(mapped);
    }
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length >= safePageSize,
    };
  } catch (error: any) {
    const errCode = String(error?.code || '').toLowerCase();
    if (errCode === 'failed-precondition') {
      return { items: [], lastDoc: null, hasMore: false };
    }
    handleFirestoreError(error, OperationType.LIST, collPath);
    return { items: [], lastDoc: null, hasMore: false };
  }
}

// Create a new conversation (optionally preserving a caller-provided permanent ID)
export async function createConversation(
  userId: string,
  title: string,
  mode: AiMode = 'general',
  model: string = 'gemini-3.5-flash',
  desiredId?: string
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || (userId && effectiveUid !== userId)) {
    return '';
  }
  const convId = isValidDocId(desiredId) ? desiredId : generateId('conv');
  const path = `conversations/${convId}`;

  try {
    const docRef = doc(db, 'conversations', convId);
    await setDoc(docRef, {
      id: convId,
      userId: effectiveUid,
      title: truncateUtf8Bytes((title || 'Percakapan Baru').trim(), 190) || 'Percakapan Baru',
      model: truncateUtf8Bytes(model || 'gemini-3.5-flash', 90),
      mode: truncateUtf8Bytes(mode || 'general', 45),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return '';
  }
}

// Update conversation title, mode, model, or archive state
export async function updateConversation(
  convId: string,
  updates: Partial<Pick<Conversation, 'title' | 'mode' | 'model' | 'archived'>>
): Promise<void> {
  const path = `conversations/${convId}`;
  try {
    const docRef = doc(db, 'conversations', convId);
    const payload: Record<string, any> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.title === 'string') {
      payload.title = truncateUtf8Bytes(updates.title.trim(), 190) || 'Percakapan';
    }
    if (typeof updates.mode === 'string') {
      payload.mode = truncateUtf8Bytes(updates.mode, 45);
    }
    if (typeof updates.model === 'string') {
      payload.model = truncateUtf8Bytes(updates.model, 90);
    }
    if (typeof updates.archived === 'boolean') {
      payload.archived = updates.archived;
      payload.archivedAt = updates.archived ? serverTimestamp() : null;
    }
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Delete conversation and child messages in atomic batches
export async function deleteConversation(convId: string, userId?: string): Promise<void> {
  const path = `conversations/${convId}`;
  try {
    const segRefsToDelete: Array<ReturnType<typeof doc>> = [];
    try {
      const msgQuery = userId
        ? query(collection(db, 'conversations', convId, 'messages'), where('userId', '==', userId), limit(500))
        : query(collection(db, 'conversations', convId, 'messages'), limit(500));
      const msgSnaps = await getDocs(msgQuery);
      for (const msgDoc of msgSnaps.docs) {
        segRefsToDelete.push(msgDoc.ref);
      }
    } catch (cleanErr) {
      console.warn('Child message cleanup non-fatal warning:', cleanErr);
    }
    segRefsToDelete.push(doc(db, 'conversations', convId));

    for (let i = 0; i < segRefsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of segRefsToDelete.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Atomically batch-delete multiple conversations and their child messages
export async function deleteConversationsBatch(convIds: string[], userId?: string): Promise<void> {
  const validIds = convIds.filter((id) => isValidDocId(id));
  if (validIds.length === 0) return;

  const refsToDelete: Array<ReturnType<typeof doc>> = [];
  await Promise.all(
    validIds.map(async (convId) => {
      try {
        const msgQuery = userId
          ? query(collection(db, 'conversations', convId, 'messages'), where('userId', '==', userId), limit(500))
          : query(collection(db, 'conversations', convId, 'messages'), limit(500));
        const msgSnaps = await getDocs(msgQuery);
        for (const msgDoc of msgSnaps.docs) {
          refsToDelete.push(msgDoc.ref);
        }
      } catch (err) {
        console.warn(`Message fetch warning during batch delete (${convId}):`, err);
      }
      refsToDelete.push(doc(db, 'conversations', convId));
    })
  );

  for (let i = 0; i < refsToDelete.length; i += 400) {
    const batch = writeBatch(db);
    for (const ref of refsToDelete.slice(i, i + 400)) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'conversations');
    }
  }
}

function getSortableTimestampMs(raw: any): number {
  if (!raw) return 0;
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof raw?.toDate === 'function') {
    try {
      const ms = raw.toDate().getTime();
      return Number.isNaN(ms) ? 0 : ms;
    } catch {
      return 0;
    }
  }
  if (typeof raw?.seconds === 'number') {
    return raw.seconds * 1000 + Math.floor((Number(raw.nanoseconds) || 0) / 1e6);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

function isGeminiApiFileUrl(url?: string): boolean {
  return typeof url === 'string' && url.includes('generativelanguage.googleapis.com');
}

function inferNormalizedAttachmentType(rawType: unknown, mimeType: string, name: string, isGif: boolean): 'image' | 'video' | 'audio' | 'file' {
  const t = typeof rawType === 'string' ? rawType.toLowerCase() : '';
  if (t === 'image' || t === 'video' || t === 'audio' || t === 'file') return t;
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') || isGif) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (/\.(png|jpe?g|webp|gif|bmp|svg|heic)$/i.test(name)) return 'image';
  if (/\.(mp4|mov|webm|mkv|avi|gifv)$/i.test(name)) return 'video';
  if (/\.(mp3|wav|ogg|m4a|aac|opus)$/i.test(name)) return 'audio';
  return 'file';
}

function normalizeMessageAttachmentFromFirestore(raw: any, fallbackId: string): any | null {
  if (!raw || typeof raw !== 'object') return null;
  const mimeType = typeof raw.mimeType === 'string' && raw.mimeType ? raw.mimeType : typeof raw.mime === 'string' ? raw.mime : 'application/octet-stream';
  const name = typeof raw.name === 'string' && raw.name ? raw.name : typeof raw.fileName === 'string' ? raw.fileName : 'Berkas';
  const isGif = Boolean(raw.isGif || mimeType.toLowerCase() === 'image/gif' || /\.gifv?(\?|$)/i.test(name));
  const type = inferNormalizedAttachmentType(raw.type, mimeType, name, isGif);
  const rawBase64 = typeof raw.base64Data === 'string' ? raw.base64Data : '';
  const directHttpUrl =
    (typeof raw.originalUrl === 'string' && raw.originalUrl) ||
    (typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url) ? raw.url : '') ||
    (typeof raw.fileUri === 'string' && /^https?:\/\//i.test(raw.fileUri) && !isGeminiApiFileUrl(raw.fileUri) ? raw.fileUri : '') ||
    undefined;
  const rawPreview =
    (typeof raw.previewUrl === 'string' && raw.previewUrl) ||
    (typeof raw.dataUrl === 'string' && raw.dataUrl) ||
    (typeof raw.url === 'string' && raw.url) ||
    (rawBase64 ? `data:${mimeType};base64,${rawBase64}` : '') ||
    directHttpUrl ||
    '';

  return {
    id: String(raw.id || fallbackId),
    name,
    size: typeof raw.size === 'number' && Number.isFinite(raw.size) ? raw.size : 0,
    mimeType,
    type,
    previewUrl: rawPreview,
    ...(directHttpUrl ? { originalUrl: directHttpUrl } : {}),
    base64Data: rawBase64,
    ...(typeof raw.fileUri === 'string' && raw.fileUri ? { fileUri: raw.fileUri } : {}),
    ...(isGif ? { isGif: true } : {}),
    ...(raw.gifMeta && typeof raw.gifMeta === 'object' ? { gifMeta: raw.gifMeta } : {}),
    ...(typeof raw.duration === 'number' && Number.isFinite(raw.duration) ? { duration: raw.duration } : {}),
    ...(Array.isArray(raw.waveform) ? { waveform: raw.waveform } : {}),
  };
}

function normalizeFirestoreMessage(docId: string, convId: string, data: any): Message {
  const rawRole = typeof data.role === 'string' ? data.role.toLowerCase() : 'user';
  const normalizedRole: 'user' | 'model' | 'system' =
    rawRole === 'model' || rawRole === 'assistant' || rawRole === 'ai'
      ? 'model'
      : rawRole === 'system'
      ? 'system'
      : 'user';

  const rawAttachments: any[] = [];
  if (Array.isArray(data.attachments)) rawAttachments.push(...data.attachments);
  if (Array.isArray(data.files)) rawAttachments.push(...data.files);
  if (Array.isArray(data.images)) {
    rawAttachments.push(
      ...data.images.map((item: any) =>
        typeof item === 'string' ? { type: 'image', mimeType: 'image/jpeg', previewUrl: item, name: 'Gambar.jpg' } : { type: 'image', ...item }
      )
    );
  }
  if (Array.isArray(data.videos)) {
    rawAttachments.push(
      ...data.videos.map((item: any) =>
        typeof item === 'string' ? { type: 'video', mimeType: 'video/mp4', previewUrl: item, originalUrl: /^https?:\/\//i.test(item) ? item : undefined, name: 'Video.mp4' } : { type: 'video', ...item }
      )
    );
  }

  const normalizedAttachments = rawAttachments
    .map((item, idx) => normalizeMessageAttachmentFromFirestore(item, `${docId}_att_${idx}`))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const seenAttIds = new Set<string>();
  const dedupedAttachments = normalizedAttachments.filter((att) => {
    const key = `${att.id}:${att.name}:${att.type}`;
    if (seenAttIds.has(key)) return false;
    seenAttIds.add(key);
    return true;
  });

  if (
    typeof data.videoUri === 'string' &&
    data.videoUri &&
    !dedupedAttachments.some((att) => att.type === 'video')
  ) {
    dedupedAttachments.push({
      id: `${docId}_video`,
      name: 'Video.mp4',
      size: 0,
      mimeType: 'video/mp4',
      type: 'video',
      previewUrl: data.videoUri,
      ...(/^https?:\/\//i.test(data.videoUri) ? { originalUrl: data.videoUri } : {}),
      base64Data: '',
    });
  }

  const effectiveContent =
    typeof data.content === 'string'
      ? data.content
      : typeof data.text === 'string'
      ? data.text
      : '';

  return {
    id: docId,
    conversationId: data.conversationId || convId,
    userId: data.userId || '',
    role: normalizedRole,
    content: effectiveContent,
    model: data.model,
    mode: data.mode,
    imageUri: data.imageUri,
    videoUri: data.videoUri,
    attachments: dedupedAttachments.length > 0 ? dedupedAttachments : undefined,
    groundingLinks: Array.isArray(data.groundingLinks) ? data.groundingLinks : undefined,
    thinkingProcess: data.thinkingProcess,
    audioUri: data.audioUri,
    launchAction: data.launchAction,
    editedAt: data.editedAt,
    createdAt: data.createdAt ?? data.timestamp ?? data.createdAtIso ?? null,
    ...(typeof data.createdAtIso === 'string' && data.createdAtIso ? { createdAtIso: data.createdAtIso } : {}),
  };
}

function getMessageSortMillis(m: Pick<Message, 'createdAt' | 'createdAtIso'>): number {
  if (m.createdAtIso) {
    const isoMs = getSortableTimestampMs(m.createdAtIso);
    if (isoMs > 0) return isoMs;
  }
  return getSortableTimestampMs(m.createdAt);
}

function compareMessagesChronologically(a: Message, b: Message): number {
  const diff = getMessageSortMillis(a) - getMessageSortMillis(b);
  if (diff !== 0) return diff;
  return a.id.localeCompare(b.id);
}

// Subscribe to latest conversation messages (bounded to pageSize, supports upward pagination)
export function subscribeMessages(
  convId: string,
  onUpdate: (
    messages: Message[],
    meta?: { oldestDoc: QueryDocumentSnapshot<DocumentData> | null; hasMoreOlder: boolean }
  ) => void,
  onError?: (error: any) => void,
  pageSize: number = 50
) {
  if (!convId || convId === 'guest_conv' || !auth.currentUser?.uid) {
    return () => {};
  }
  const collPath = `conversations/${convId}/messages`;
  const safePageSize = Math.min(200, Math.max(15, pageSize));
  let active = true;
  let innerUnsub: (() => void) | null = null;

  const mapSnapshot = (snapshot: any): Message[] => {
    const messages: Message[] = [];
    for (const docSnap of snapshot.docs) {
      try {
        messages.push(normalizeFirestoreMessage(docSnap.id, convId, docSnap.data()));
      } catch {
        // Skip malformed message without breaking the rest of the chat
      }
    }
    return messages.sort(compareMessagesChronologically);
  };

  const attachListener = (orderMode: 'full' | 'createdAtOnly' | 'unordered') => {
    const q =
      orderMode === 'full'
        ? query(
            collection(db, 'conversations', convId, 'messages'),
            orderBy('createdAt', 'desc'),
            orderBy(documentId(), 'desc'),
            limit(safePageSize)
          )
        : orderMode === 'createdAtOnly'
        ? query(
            collection(db, 'conversations', convId, 'messages'),
            orderBy('createdAt', 'desc'),
            limit(safePageSize)
          )
        : query(collection(db, 'conversations', convId, 'messages'), limit(safePageSize));

    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const oldestDoc =
          orderMode !== 'unordered' && snapshot.docs.length > 0
            ? (snapshot.docs[snapshot.docs.length - 1] as QueryDocumentSnapshot<DocumentData>)
            : null;
        const hasMoreOlder = orderMode !== 'unordered' && snapshot.docs.length >= safePageSize;
        onUpdate(mapSnapshot(snapshot), { oldestDoc, hasMoreOlder });
      },
      (error) => {
        if (!active) return;
        const errCode = String((error as any)?.code || '').toLowerCase();
        if (errCode === 'failed-precondition') {
          try {
            innerUnsub?.();
          } catch {}
          if (orderMode === 'full') {
            attachListener('createdAtOnly');
            return;
          }
          if (orderMode === 'createdAtOnly') {
            attachListener('unordered');
            return;
          }
        }
        onError?.(error);
        try {
          handleFirestoreError(error, OperationType.LIST, collPath);
        } catch (handledErr) {
          console.warn('Message subscription fallback active:', handledErr);
        }
      }
    );
  };

  attachListener('full');

  return () => {
    active = false;
    try {
      innerUnsub?.();
    } catch {}
  };
}

// Paginate older messages upward using Firestore cursor
export async function loadOlderMessages(
  convId: string,
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize: number = 40
): Promise<{
  items: Message[];
  oldestDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  if (!convId || convId === 'guest_conv' || !auth.currentUser?.uid) {
    return { items: [], oldestDoc: null, hasMore: false };
  }
  const collPath = `conversations/${convId}/messages`;
  const safePageSize = Math.min(200, Math.max(10, pageSize));
  try {
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursorDoc),
      limit(safePageSize)
    );
    const snap = await getDocs(q);
    const items: Message[] = [];
    for (const d of snap.docs) {
      try {
        items.push(normalizeFirestoreMessage(d.id, convId, d.data()));
      } catch {}
    }
    items.sort(compareMessagesChronologically);
    return {
      items,
      oldestDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length >= safePageSize,
    };
  } catch (error: any) {
    const errCode = String(error?.code || '').toLowerCase();
    if (errCode === 'failed-precondition') {
      try {
        const fallbackQ = query(
          collection(db, 'conversations', convId, 'messages'),
          orderBy('createdAt', 'desc'),
          startAfter(cursorDoc),
          limit(safePageSize)
        );
        const snap = await getDocs(fallbackQ);
        const items: Message[] = [];
        for (const d of snap.docs) {
          try {
            items.push(normalizeFirestoreMessage(d.id, convId, d.data()));
          } catch {}
        }
        items.sort(compareMessagesChronologically);
        return {
          items,
          oldestDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: snap.docs.length >= safePageSize,
        };
      } catch {
        return { items: [], oldestDoc: null, hasMore: false };
      }
    }
    handleFirestoreError(error, OperationType.LIST, collPath);
    return { items: [], oldestDoc: null, hasMore: false };
  }
}

export interface AddMessageInput {
  id?: string;
  role: 'user' | 'model' | 'system';
  content: string;
  model?: string;
  mode?: string;
  imageUri?: string;
  videoUri?: string;
  attachments?: any[];
  groundingLinks?: any[];
  thinkingProcess?: string;
  audioUri?: string;
  launchAction?: any;
  createdAtIso?: string;
}

function buildSanitizedMessageDocPayload(
  convId: string,
  effectiveUid: string,
  messageId: string,
  message: AddMessageInput
): Record<string, any> {
  const dataToSave: any = {
    id: messageId,
    conversationId: convId,
    userId: effectiveUid,
    role: message.role,
    content: truncateUtf8Bytes(message.content || '', 48000),
    createdAt: serverTimestamp(),
  };

  if (typeof message.createdAtIso === 'string' && message.createdAtIso.trim()) {
    dataToSave.createdAtIso = truncateUtf8Bytes(message.createdAtIso.trim(), 58);
  }
  if (message.model) {
    dataToSave.model = truncateUtf8Bytes(String(message.model), 96);
  }
  if (message.mode) {
    dataToSave.mode = truncateUtf8Bytes(String(message.mode), 48);
  }
  if (message.imageUri && message.imageUri.length <= 5000) {
    const safeImg = truncateUtf8Bytes(message.imageUri, 4900);
    if (safeImg === message.imageUri) dataToSave.imageUri = safeImg;
  }
  if (message.videoUri && message.videoUri.length <= 5000) {
    const safeVid = truncateUtf8Bytes(message.videoUri, 4900);
    if (safeVid === message.videoUri) dataToSave.videoUri = safeVid;
  }
  if (message.thinkingProcess) {
    dataToSave.thinkingProcess = truncateUtf8Bytes(message.thinkingProcess, 48000);
  }
  if (message.audioUri && message.audioUri.length <= 48000) {
    const safeAudio = truncateUtf8Bytes(message.audioUri, 48000);
    if (safeAudio === message.audioUri) dataToSave.audioUri = safeAudio;
  }

  if (message.attachments && Array.isArray(message.attachments) && message.attachments.length > 0) {
    let remainingInlineBudget = 600000;
    dataToSave.attachments = message.attachments.slice(0, 10).map((a) => {
      const mimeType = truncateUtf8Bytes(String(a.mimeType || 'image/jpeg'), 64);
      let safePreview = '';
      if (typeof a.previewUrl === 'string' && a.previewUrl) {
        if (a.previewUrl.length <= 200000 && a.previewUrl.length <= remainingInlineBudget) {
          safePreview = a.previewUrl;
          if (a.previewUrl.startsWith('data:')) remainingInlineBudget -= a.previewUrl.length;
        }
      } else if (
        typeof a.base64Data === 'string' &&
        a.base64Data &&
        a.base64Data.length <= 140000 &&
        a.base64Data.length <= remainingInlineBudget
      ) {
        safePreview = `data:${mimeType};base64,${a.base64Data}`;
        remainingInlineBudget -= safePreview.length;
      }

      const safeOriginalUrl =
        typeof a.originalUrl === 'string' && /^https?:\/\//i.test(a.originalUrl) && a.originalUrl.length <= 4000
          ? a.originalUrl
          : undefined;
      const safeFileUri =
        typeof a.fileUri === 'string' && a.fileUri.length <= 4000 ? a.fileUri : undefined;

      return {
        id: truncateUtf8Bytes(String(a.id || generateId('att')), 64),
        name: truncateUtf8Bytes(String(a.name || 'Berkas'), 128),
        size: typeof a.size === 'number' ? a.size : 0,
        mimeType,
        type: truncateUtf8Bytes(String(a.type || 'image'), 20),
        previewUrl: safePreview,
        ...(safeOriginalUrl ? { originalUrl: safeOriginalUrl } : {}),
        ...(safeFileUri ? { fileUri: safeFileUri } : {}),
        ...(a.isGif ? { isGif: true } : {}),
        ...(a.gifMeta
          ? {
              gifMeta: {
                ...(typeof a.gifMeta.frameCount === 'number' ? { frameCount: a.gifMeta.frameCount } : {}),
                ...(typeof a.gifMeta.durationMs === 'number' ? { durationMs: a.gifMeta.durationMs } : {}),
                ...(typeof a.gifMeta.hasAudio === 'boolean' ? { hasAudio: a.gifMeta.hasAudio } : {}),
              },
            }
          : {}),
        ...(typeof a.duration === 'number' && Number.isFinite(a.duration)
          ? { duration: Math.max(0, Math.round(a.duration * 10) / 10) }
          : {}),
        ...(Array.isArray(a.waveform)
          ? {
              waveform: a.waveform
                .slice(0, 64)
                .map((n: unknown) => Math.max(0.05, Math.min(1, Number(n) || 0.2))),
            }
          : {}),
      };
    });
  }

  if (message.groundingLinks && Array.isArray(message.groundingLinks) && message.groundingLinks.length > 0) {
    dataToSave.groundingLinks = message.groundingLinks.slice(0, 20).map((g) => ({
      title: truncateUtf8Bytes(String(g.title || ''), 200),
      uri: truncateUtf8Bytes(String(g.uri || ''), 1000),
    }));
  }

  return dataToSave;
}

// Atomically create a new conversation and its initial message in 1 writeBatch
export async function createConversationWithMessage(
  userId: string,
  title: string,
  mode: AiMode = 'general',
  model: string = 'gemini-3.5-flash',
  message: AddMessageInput,
  desiredConvId?: string
): Promise<{ convId: string; messageId: string }> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || (userId && effectiveUid !== userId)) {
    return { convId: '', messageId: '' };
  }
  const convId = isValidDocId(desiredConvId) ? desiredConvId : generateId('conv');
  const messageId = isValidDocId(message.id) ? message.id : generateId('msg');
  const convRef = doc(db, 'conversations', convId);
  const msgRef = doc(db, 'conversations', convId, 'messages', messageId);

  try {
    const batch = writeBatch(db);
    batch.set(convRef, {
      id: convId,
      userId: effectiveUid,
      title: truncateUtf8Bytes((title || 'Percakapan Baru').trim(), 190) || 'Percakapan Baru',
      model: truncateUtf8Bytes(model || 'gemini-3.5-flash', 90),
      mode: truncateUtf8Bytes(mode || 'general', 45),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(msgRef, buildSanitizedMessageDocPayload(convId, effectiveUid, messageId, message));
    await batch.commit();
    return { convId, messageId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conversations/${convId}`);
    return { convId: '', messageId: '' };
  }
}

// Add a single message turn batched with parent conversation updatedAt touch
export async function addMessage(
  convId: string,
  userId: string,
  message: AddMessageInput
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || !convId || convId === 'guest_conv' || (userId && effectiveUid !== userId)) {
    return '';
  }
  const messageId = isValidDocId(message.id) ? message.id : generateId('msg');
  const path = `conversations/${convId}/messages/${messageId}`;
  const docRef = doc(db, 'conversations', convId, 'messages', messageId);
  const convRef = doc(db, 'conversations', convId);
  const dataToSave = buildSanitizedMessageDocPayload(convId, effectiveUid, messageId, message);

  try {
    const batch = writeBatch(db);
    batch.update(convRef, { updatedAt: serverTimestamp() });
    batch.set(docRef, dataToSave);
    await batch.commit();
    return messageId;
  } catch (batchErr: any) {
    const touchCode = String(batchErr?.code || '').toLowerCase();
    const touchMsg = String(batchErr?.message || '').toLowerCase();
    const mayBeMissingParent =
      touchCode === 'not-found' ||
      touchCode === 'permission-denied' ||
      touchMsg.includes('no document to update') ||
      touchMsg.includes('missing or insufficient permissions');

    if (mayBeMissingParent) {
      try {
        const fallbackTitle =
          truncateUtf8Bytes((message.content || '').trim(), 60) || 'Percakapan';
        const createBatch = writeBatch(db);
        createBatch.set(convRef, {
          id: convId,
          userId: effectiveUid,
          title: fallbackTitle,
          model: truncateUtf8Bytes(String(message.model || 'gemini-3.5-flash'), 96),
          mode: truncateUtf8Bytes(String(message.mode || 'general'), 48),
          archived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createBatch.set(docRef, dataToSave);
        await createBatch.commit();
        return messageId;
      } catch (recreateErr) {
        handleFirestoreError(recreateErr, OperationType.CREATE, path);
        return '';
      }
    }
    handleFirestoreError(batchErr, OperationType.CREATE, path);
    return '';
  }
}

// Update a message content (e.g. edit text when typo/salah ketik)
export async function updateMessage(
  convId: string,
  messageId: string,
  newContent: string
): Promise<void> {
  const path = `conversations/${convId}/messages/${messageId}`;
  try {
    const docRef = doc(db, 'conversations', convId, 'messages', messageId);
    await updateDoc(docRef, {
      content: truncateUtf8Bytes(newContent || '', 48000),
      editedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Atomically update edited message, delete subsequent messages, and touch conversation timestamp in 1 batch
export async function editMessageAndPruneBatch(
  convId: string,
  messageId: string,
  newContent: string,
  subsequentMessageIds: string[]
): Promise<void> {
  if (!convId || !isValidDocId(messageId)) return;
  const validDeleteIds = (subsequentMessageIds || []).filter((id) => isValidDocId(id));
  const convRef = doc(db, 'conversations', convId);
  const msgRef = doc(db, 'conversations', convId, 'messages', messageId);

  const firstChunkDeletes = validDeleteIds.slice(0, 395);
  const remainingDeletes = validDeleteIds.slice(395);

  const batch = writeBatch(db);
  batch.update(msgRef, {
    content: truncateUtf8Bytes(newContent || '', 48000),
    editedAt: serverTimestamp(),
  });
  batch.update(convRef, { updatedAt: serverTimestamp() });
  for (const delId of firstChunkDeletes) {
    batch.delete(doc(db, 'conversations', convId, 'messages', delId));
  }

  try {
    await batch.commit();
  } catch (error) {
    // Fallback if any single subsequent message was already removed
    await updateMessage(convId, messageId, newContent);
    if (firstChunkDeletes.length > 0) {
      await deleteMessagesBatch(convId, firstChunkDeletes);
    }
    console.warn('Atomic edit+prune batch fallback:', error);
  }

  if (remainingDeletes.length > 0) {
    await deleteMessagesBatch(convId, remainingDeletes);
  }
}

// Delete a single message from Firestore
export async function deleteMessage(
  convId: string,
  messageId: string
): Promise<void> {
  const path = `conversations/${convId}/messages/${messageId}`;
  try {
    const docRef = doc(db, 'conversations', convId, 'messages', messageId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Atomically delete multiple messages in batches so onSnapshot never sees partial pruned states
export async function deleteMessagesBatch(
  convId: string,
  messageIds: string[]
): Promise<void> {
  if (!convId || !Array.isArray(messageIds) || messageIds.length === 0) return;
  const validIds = messageIds.filter((id) => isValidDocId(id));
  if (validIds.length === 0) return;

  for (let i = 0; i < validIds.length; i += 400) {
    const chunk = validIds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const msgId of chunk) {
      batch.delete(doc(db, 'conversations', convId, 'messages', msgId));
    }
    try {
      await batch.commit();
    } catch (error) {
      for (const msgId of chunk) {
        await deleteDoc(doc(db, 'conversations', convId, 'messages', msgId)).catch(() => {});
      }
      console.warn('Batch delete fallback triggered:', error);
    }
  }
}

// Fetch bounded recent messages for a conversation one-time (default 200 for archive snapshots)
export async function getConversationMessages(
  convId: string,
  maxLimit: number = 200
): Promise<Message[]> {
  const collPath = `conversations/${convId}/messages`;
  const safeLimit = Math.min(500, Math.max(1, maxLimit));
  const mapDocs = (docs: any[]): Message[] => {
    const out: Message[] = [];
    for (const docSnap of docs) {
      try {
        out.push(normalizeFirestoreMessage(docSnap.id, convId, docSnap.data()));
      } catch {}
    }
    return out.sort(compareMessagesChronologically);
  };

  try {
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return mapDocs(snap.docs);
  } catch (error: any) {
    const errCode = String(error?.code || '').toLowerCase();
    if (errCode === 'failed-precondition') {
      try {
        const fallbackSnap = await getDocs(
          query(collection(db, 'conversations', convId, 'messages'), orderBy('createdAt', 'desc'), limit(safeLimit))
        );
        return mapDocs(fallbackSnap.docs);
      } catch {
        try {
          const unorderedSnap = await getDocs(
            query(collection(db, 'conversations', convId, 'messages'), limit(safeLimit))
          );
          return mapDocs(unorderedSnap.docs);
        } catch (fallbackErr) {
          handleFirestoreError(fallbackErr, OperationType.LIST, collPath);
          return [];
        }
      }
    }
    handleFirestoreError(error, OperationType.LIST, collPath);
    return [];
  }
}

function sanitizeArchivedMessagesForFirestore(
  msgs?: ArchivedMessageSnapshot[]
): ArchivedMessageSnapshot[] {
  if (!Array.isArray(msgs) || msgs.length === 0) return [];
  // Enforce <= 200 messages and keep total serialized size well below Firestore 1MB limit
  const trimmed = msgs.slice(-200);
  let runningBytes = 0;
  const MAX_TOTAL_BYTES = 550000;
  const result: ArchivedMessageSnapshot[] = [];

  for (const m of trimmed) {
    const contentBudget = trimmed.length > 60 ? 3500 : 8000;
    const content = String(m.content || '').slice(0, contentBudget);
    let imageUri = m.imageUri && String(m.imageUri).length <= 40000 ? String(m.imageUri) : undefined;

    const cleanAttachments = Array.isArray(m.attachments)
      ? m.attachments.slice(0, 8).map((a) => ({
          id: String(a.id || 'att').slice(0, 64),
          name: String(a.name || 'Lampiran').slice(0, 128),
          size: typeof a.size === 'number' ? a.size : 0,
          mimeType: String(a.mimeType || 'application/octet-stream').slice(0, 64),
          type: (a.type || 'file') as 'image' | 'video' | 'audio' | 'file',
          ...(a.previewUrl && String(a.previewUrl).length <= (a.type === 'audio' ? 80000 : 24000)
            ? { previewUrl: String(a.previewUrl) }
            : {}),
          ...(typeof a.duration === 'number' ? { duration: a.duration } : {}),
          ...(Array.isArray(a.waveform) ? { waveform: a.waveform.slice(0, 48) } : {}),
        }))
      : undefined;

    const cleanLinks = Array.isArray(m.groundingLinks)
      ? m.groundingLinks.slice(0, 10).map((g) => ({
          title: String(g.title || '').slice(0, 160),
          uri: String(g.uri || '').slice(0, 600),
        }))
      : undefined;

    const entrySize =
      content.length +
      (imageUri?.length || 0) +
      JSON.stringify(cleanAttachments || []).length +
      JSON.stringify(cleanLinks || []).length;

    if (runningBytes + entrySize > MAX_TOTAL_BYTES) {
      // Strip inline base64 previews first if approaching Firestore budget while preserving all message text
      imageUri = imageUri && imageUri.startsWith('http') ? imageUri : undefined;
    }

    runningBytes += content.length + (imageUri?.length || 0);
    if (runningBytes > 680000) break;

    const entry: ArchivedMessageSnapshot = {
      id: String(m.id || generateId('msg')).slice(0, 64),
      role: m.role,
      content,
      ...(m.model ? { model: String(m.model).slice(0, 100) } : {}),
      ...(m.mode ? { mode: String(m.mode).slice(0, 50) } : {}),
      ...(imageUri ? { imageUri } : {}),
      ...(cleanAttachments && cleanAttachments.length > 0 ? { attachments: cleanAttachments } : {}),
      ...(cleanLinks && cleanLinks.length > 0 ? { groundingLinks: cleanLinks } : {}),
      ...(m.createdAtIso ? { createdAtIso: String(m.createdAtIso).slice(0, 60) } : {}),
    };
    result.push(entry);
  }
  return result;
}

function mapLibraryDoc(docSnap: QueryDocumentSnapshot<DocumentData>): LibraryItem {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    userId: d.userId,
    title: d.title || 'Item Pustaka',
    category: d.category || 'archive',
    kind: d.kind || 'note',
    type: d.type || 'Item',
    date: d.date || '',
    size: d.size,
    previewUrl: d.previewUrl,
    imageMediaKey: d.imageMediaKey,
    snippet: d.snippet,
    badge: d.badge,
    sourceConvId: d.sourceConvId,
    sourceMessageId: d.sourceMessageId,
    model: d.model,
    mode: d.mode,
    archivedMessages: Array.isArray(d.archivedMessages) ? d.archivedMessages : undefined,
    createdAtIso: d.createdAtIso || new Date().toISOString(),
    updatedAtIso: d.updatedAtIso || d.createdAtIso || new Date().toISOString(),
  };
}

// Subscribe to User Library Items & Archived Chats (bounded page + cursor pagination)
export function subscribeLibraryItems(
  userId: string,
  onUpdate: (
    items: LibraryItem[],
    meta?: { lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }
  ) => void,
  onError?: (error: any) => void,
  pageSize: number = 30
) {
  const collPath = `users/${userId}/library`;
  const safePageSize = Math.min(100, Math.max(10, pageSize));
  let active = true;
  let innerUnsub: (() => void) | null = null;

  const attachListener = (ordered: boolean) => {
    const q = ordered
      ? query(
          collection(db, 'users', userId, 'library'),
          where('userId', '==', userId),
          orderBy('updatedAt', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(safePageSize)
        )
      : query(
          collection(db, 'users', userId, 'library'),
          where('userId', '==', userId),
          limit(safePageSize)
        );

    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const items = snapshot.docs.map((docSnap) => mapLibraryDoc(docSnap));
        items.sort((a, b) =>
          String(b.updatedAtIso || b.createdAtIso).localeCompare(String(a.updatedAtIso || a.createdAtIso))
        );
        const lastDoc =
          ordered && snapshot.docs.length > 0
            ? (snapshot.docs[snapshot.docs.length - 1] as QueryDocumentSnapshot<DocumentData>)
            : null;
        const hasMore = ordered && snapshot.docs.length >= safePageSize;
        onUpdate(items, { lastDoc, hasMore });
      },
      (error) => {
        if (!active) return;
        const errCode = String((error as any)?.code || '').toLowerCase();
        if (ordered && errCode === 'failed-precondition') {
          try {
            innerUnsub?.();
          } catch {}
          attachListener(false);
          return;
        }
        onError?.(error);
        try {
          handleFirestoreError(error, OperationType.LIST, collPath);
        } catch (handledErr) {
          console.warn('Library subscription fallback active:', handledErr);
        }
      }
    );
  };

  attachListener(true);

  return () => {
    active = false;
    try {
      innerUnsub?.();
    } catch {}
  };
}

// Fetch next page of older library items on demand via cursor
export async function loadMoreLibraryItems(
  userId: string,
  cursorDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize: number = 30
): Promise<PaginatedResult<LibraryItem>> {
  const collPath = `users/${userId}/library`;
  const safePageSize = Math.min(100, Math.max(10, pageSize));
  try {
    const q = query(
      collection(db, 'users', userId, 'library'),
      where('userId', '==', userId),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursorDoc),
      limit(safePageSize)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapLibraryDoc(d));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length >= safePageSize,
    };
  } catch (error: any) {
    const errCode = String(error?.code || '').toLowerCase();
    if (errCode === 'failed-precondition') {
      return { items: [], lastDoc: null, hasMore: false };
    }
    handleFirestoreError(error, OperationType.LIST, collPath);
    return { items: [], lastDoc: null, hasMore: false };
  }
}

function buildLibraryPayloads(
  userId: string,
  item: LibraryItem
): {
  safeId: string;
  updatePayload: Record<string, any>;
  createPayload: Record<string, any>;
} {
  const safeId = String(item.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const cleanPreview =
    item.previewUrl && item.previewUrl.length <= 210000 ? item.previewUrl : undefined;
  const cleanArchivedMessages =
    item.kind === 'chat' ? sanitizeArchivedMessagesForFirestore(item.archivedMessages) : undefined;
  const safeTitle = (item.title || '').trim().slice(0, 200) || 'Item Pustaka';

  const updatePayload: Record<string, any> = {
    title: safeTitle,
    type: (item.type || 'Item').slice(0, 100),
    date: (item.date || '').slice(0, 60),
    updatedAtIso: (item.updatedAtIso || new Date().toISOString()).slice(0, 60),
    updatedAt: serverTimestamp(),
  };
  if (cleanPreview !== undefined) updatePayload.previewUrl = cleanPreview;
  if (item.imageMediaKey) updatePayload.imageMediaKey = String(item.imageMediaKey).slice(0, 128);
  if (item.snippet) updatePayload.snippet = String(item.snippet).slice(0, 1000);
  if (cleanArchivedMessages !== undefined) updatePayload.archivedMessages = cleanArchivedMessages;

  const createPayload: Record<string, any> = {
    id: safeId,
    userId,
    title: safeTitle,
    category: item.category,
    kind: item.kind,
    type: (item.type || 'Item').slice(0, 100),
    date: (item.date || '').slice(0, 60),
    createdAtIso: (item.createdAtIso || new Date().toISOString()).slice(0, 60),
    updatedAtIso: (item.updatedAtIso || new Date().toISOString()).slice(0, 60),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (item.size) createPayload.size = String(item.size).slice(0, 40);
  if (cleanPreview) createPayload.previewUrl = cleanPreview;
  if (item.imageMediaKey) createPayload.imageMediaKey = String(item.imageMediaKey).slice(0, 128);
  if (item.snippet) createPayload.snippet = String(item.snippet).slice(0, 1000);
  if (item.badge) createPayload.badge = String(item.badge).slice(0, 50);
  if (item.sourceConvId) createPayload.sourceConvId = String(item.sourceConvId).slice(0, 128);
  if (item.sourceMessageId) createPayload.sourceMessageId = String(item.sourceMessageId).slice(0, 128);
  if (item.model) createPayload.model = String(item.model).slice(0, 100);
  if (item.mode) createPayload.mode = String(item.mode).slice(0, 50);
  if (cleanArchivedMessages !== undefined) createPayload.archivedMessages = cleanArchivedMessages;

  return { safeId, updatePayload, createPayload };
}

// Persist or update a Library Item (image or archived chat snapshot) in Firestore
export async function saveLibraryItemToCloud(
  userId: string,
  item: LibraryItem
): Promise<void> {
  const { safeId, updatePayload, createPayload } = buildLibraryPayloads(userId, item);
  const path = `users/${userId}/library/${safeId}`;
  const docRef = doc(db, 'users', userId, 'library', safeId);

  let docExists = false;
  try {
    const existingSnap = await getDoc(docRef);
    docExists = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return;
  }

  if (docExists) {
    try {
      await updateDoc(docRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return;
  }

  try {
    await setDoc(docRef, createPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// Batch-save multiple Library Items in atomic writeBatch chunks
export async function saveLibraryItemsBatch(
  userId: string,
  items: LibraryItem[]
): Promise<void> {
  if (!userId || !Array.isArray(items) || items.length === 0) return;

  const prepared = await Promise.all(
    items.map(async (item) => {
      const payloads = buildLibraryPayloads(userId, item);
      const docRef = doc(db, 'users', userId, 'library', payloads.safeId);
      let exists = false;
      try {
        const snap = await getDoc(docRef);
        exists = snap.exists();
      } catch {
        exists = false;
      }
      return { docRef, exists, ...payloads };
    })
  );

  for (let i = 0; i < prepared.length; i += 400) {
    const batch = writeBatch(db);
    for (const entry of prepared.slice(i, i + 400)) {
      if (entry.exists) {
        batch.update(entry.docRef, entry.updatePayload);
      } else {
        batch.set(entry.docRef, entry.createPayload);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/library`);
    }
  }
}

// Atomically save archive snapshot to Library and mark source conversation archived in 1 writeBatch
export async function archiveConversationAtomic(
  userId: string,
  archivedItem: LibraryItem,
  convId: string
): Promise<void> {
  const { safeId, updatePayload, createPayload } = buildLibraryPayloads(userId, archivedItem);
  const libRef = doc(db, 'users', userId, 'library', safeId);
  const convRef = doc(db, 'conversations', convId);

  let libExists = false;
  try {
    const existingLib = await getDoc(libRef);
    libExists = existingLib.exists();
  } catch {
    libExists = false;
  }

  try {
    const batch = writeBatch(db);
    if (libExists) {
      batch.update(libRef, updatePayload);
    } else {
      batch.set(libRef, createPayload);
    }
    if (isValidDocId(convId)) {
      batch.update(convRef, {
        archived: true,
        archivedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    // Fallback if parent conversation didn't exist in Firestore yet
    await saveLibraryItemToCloud(userId, archivedItem);
    if (isValidDocId(convId)) {
      await updateConversation(convId, { archived: true }).catch(() => {});
    }
    console.warn('archiveConversationAtomic fallback:', error);
  }
}

export async function deleteLibraryItemFromCloud(
  userId: string,
  itemId: string
): Promise<void> {
  const safeId = String(itemId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `users/${userId}/library/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'library', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Restore an archived conversation snapshot back into active Cloud Firestore atomically with writeBatch
export async function restoreArchivedConversation(
  userId: string,
  archivedItem: LibraryItem
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || (userId && effectiveUid !== userId)) {
    throw new Error('Autentikasi diperlukan untuk memulihkan arsip chat.');
  }

  const mode = (archivedItem.mode as AiMode) || 'general';
  const model = truncateUtf8Bytes(archivedItem.model || 'gemini-3.5-flash', 90);
  const safeTitle =
    truncateUtf8Bytes((archivedItem.title || 'Percakapan Dipulihkan').trim(), 190) ||
    'Percakapan Dipulihkan';

  const rawSourceConvId = typeof archivedItem.sourceConvId === 'string' ? archivedItem.sourceConvId.trim() : '';
  const targetConvId = isValidDocId(rawSourceConvId) ? rawSourceConvId : generateId('conv');
  const convRef = doc(db, 'conversations', targetConvId);

  const msgs = Array.isArray(archivedItem.archivedMessages) ? archivedItem.archivedMessages : [];
  const resolvedMsgIds = msgs.map((m, idx) =>
    isValidDocId(m?.id) ? m.id.trim() : `msg_restored_${targetConvId.slice(-8)}_${idx}`
  );

  // Clear any deletion tombstones for this restored conversation & its messages across Web/Android DBs
  await clearSyncTombstones({
    conversations: [targetConvId],
    messages: resolvedMsgIds.map((messageId) => ({ conversationId: targetConvId, messageId })),
  }).catch(() => {});

  // 1. Check existing conversation and bounded recent messages
  let convExists = false;
  try {
    const existingConv = await getDoc(convRef);
    convExists = existingConv.exists();
  } catch {
    convExists = false;
  }

  const existingMsgIds = new Set<string>();
  if (convExists) {
    try {
      const existingSnap = await getDocs(
        query(collection(db, 'conversations', targetConvId, 'messages'), limit(220))
      );
      for (const d of existingSnap.docs) {
        existingMsgIds.add(d.id);
      }
    } catch {}
  }

  const fallbackBaseMs = Date.now() - Math.max(msgs.length, 1) * 1000;
  const toCreate: Array<{ msgId: string; payload: Record<string, any> }> = [];

  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const msgId = resolvedMsgIds[i];
    if (existingMsgIds.has(msgId)) continue;
    existingMsgIds.add(msgId);

    const createdAtIso =
      typeof m.createdAtIso === 'string' && m.createdAtIso.trim()
        ? truncateUtf8Bytes(m.createdAtIso.trim(), 58)
        : new Date(fallbackBaseMs + i * 1000).toISOString();

    const data: Record<string, any> = {
      id: msgId,
      conversationId: targetConvId,
      userId: effectiveUid,
      role: m.role === 'model' || m.role === 'system' ? m.role : 'user',
      content: truncateUtf8Bytes(m.content || '', 48000),
      createdAt: serverTimestamp(),
      createdAtIso,
    };

    if (m.model) data.model = truncateUtf8Bytes(String(m.model), 96);
    if (m.mode) data.mode = truncateUtf8Bytes(String(m.mode), 48);
    if (m.imageUri && m.imageUri.length <= 5000) {
      const safeImg = truncateUtf8Bytes(m.imageUri, 4900);
      if (safeImg === m.imageUri) data.imageUri = safeImg;
    }
    if (Array.isArray(m.attachments) && m.attachments.length > 0) {
      let remainingBudget = 550000;
      data.attachments = m.attachments.slice(0, 10).map((a: any, aIdx: number) => {
        const mimeType = truncateUtf8Bytes(String(a.mimeType || 'image/jpeg'), 64);
        let safePreview = '';
        if (typeof a.previewUrl === 'string' && a.previewUrl && a.previewUrl.length <= 200000 && a.previewUrl.length <= remainingBudget) {
          safePreview = a.previewUrl;
          if (a.previewUrl.startsWith('data:')) remainingBudget -= a.previewUrl.length;
        }
        return {
          id: truncateUtf8Bytes(String(a.id || `${msgId}_att_${aIdx}`), 64),
          name: truncateUtf8Bytes(String(a.name || 'Lampiran'), 128),
          size: typeof a.size === 'number' ? a.size : 0,
          mimeType,
          type: truncateUtf8Bytes(String(a.type || 'image'), 20),
          previewUrl: safePreview,
          ...(typeof a.duration === 'number' && Number.isFinite(a.duration) ? { duration: a.duration } : {}),
          ...(Array.isArray(a.waveform) ? { waveform: a.waveform.slice(0, 64) } : {}),
        };
      });
    }
    if (Array.isArray(m.groundingLinks) && m.groundingLinks.length > 0) {
      data.groundingLinks = m.groundingLinks.slice(0, 20).map((g) => ({
        title: truncateUtf8Bytes(String(g.title || ''), 200),
        uri: truncateUtf8Bytes(String(g.uri || ''), 1000),
      }));
    }

    toCreate.push({ msgId, payload: data });
  }

  // 2. Commit conversation restore + message batch atomically
  const firstBatch = writeBatch(db);
  if (convExists) {
    firstBatch.update(convRef, {
      title: safeTitle,
      mode: truncateUtf8Bytes(mode, 45),
      model,
      archived: false,
      archivedAt: null,
      updatedAt: serverTimestamp(),
    });
  } else {
    firstBatch.set(convRef, {
      id: targetConvId,
      userId: effectiveUid,
      title: safeTitle,
      model,
      mode: truncateUtf8Bytes(mode, 45),
      archived: false,
      archivedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  for (const item of toCreate.slice(0, 399)) {
    firstBatch.set(doc(db, 'conversations', targetConvId, 'messages', item.msgId), item.payload);
  }
  await firstBatch.commit();

  for (let i = 399; i < toCreate.length; i += 400) {
    const batch = writeBatch(db);
    for (const item of toCreate.slice(i, i + 400)) {
      batch.set(doc(db, 'conversations', targetConvId, 'messages', item.msgId), item.payload);
    }
    await batch.commit();
  }

  syncWithAndroidBridge({
    direction: 'web-to-android',
    conversationId: targetConvId,
    limit: 30,
  }).catch(() => {});

  return targetConvId;
}

export interface UserSyncSettingsPayload {
  id: string;
  userId: string;
  source: 'web' | 'android' | 'backend';
  username?: string;
  language?: 'Indonesia' | 'English';
  tone?: string;
  languageStyle?: string;
  customPrompt?: string;
  theme?: string;
  accentColor?: string;
  darkMode?: boolean;
  fontSize?: 'kecil' | 'normal' | 'besar';
  enterToSend?: boolean;
  webSearchDefault?: boolean;
  homepageSuggestions?: boolean;
  voiceEnabled?: boolean;
  voicePersona?: string;
  geminiVoice?: string;
  voiceLanguage?: 'auto' | 'id-ID' | 'en-US';
  speechSpeed?: '0.75x' | '1x' | '1.25x' | '1.5x';
  saveChatHistory?: boolean;
  memoryEnabled?: boolean;
  autoMemoryExtraction?: boolean;
  userBio?: string;
  responsePreferences?: string;
  memorySummary?: string;
  memorySummaryUpdatedAt?: string;
  createdAt?: any;
  updatedAt?: any;
}

function buildSyncSettingsPatch(settings: Partial<UserSettings>): Partial<UserSyncSettingsPayload> {
  const patch: Partial<UserSyncSettingsPayload> = {};
  if (typeof settings.username === 'string') {
    patch.username = truncateUtf8Bytes(settings.username.trim(), 96);
  }
  if (settings.language === 'Indonesia' || settings.language === 'English') {
    patch.language = settings.language;
  }
  if (typeof settings.tone === 'string' && settings.tone.trim()) {
    patch.tone = truncateUtf8Bytes(settings.tone.trim(), 38);
  }
  if (typeof settings.languageStyle === 'string' && settings.languageStyle.trim()) {
    patch.languageStyle = truncateUtf8Bytes(settings.languageStyle.trim(), 38);
  }
  if (typeof settings.customPrompt === 'string') {
    patch.customPrompt = truncateUtf8Bytes(settings.customPrompt, 3900);
  }
  if (typeof settings.theme === 'string' && settings.theme.trim()) {
    patch.theme = truncateUtf8Bytes(settings.theme.trim(), 38);
  }
  if (typeof settings.accentColor === 'string' && settings.accentColor.trim()) {
    patch.accentColor = truncateUtf8Bytes(settings.accentColor.trim(), 38);
  }
  if (typeof settings.darkMode === 'boolean') {
    patch.darkMode = settings.darkMode;
  }
  if (settings.fontSize === 'kecil' || settings.fontSize === 'normal' || settings.fontSize === 'besar') {
    patch.fontSize = settings.fontSize;
  }
  if (typeof settings.enterToSend === 'boolean') {
    patch.enterToSend = settings.enterToSend;
  }
  if (typeof settings.webSearchDefault === 'boolean') {
    patch.webSearchDefault = settings.webSearchDefault;
  }
  if (typeof settings.homepageSuggestions === 'boolean') {
    patch.homepageSuggestions = settings.homepageSuggestions;
  }
  if (typeof settings.voiceEnabled === 'boolean') {
    patch.voiceEnabled = settings.voiceEnabled;
  } else if (typeof settings.voiceResponses === 'boolean') {
    patch.voiceEnabled = settings.voiceResponses;
  }
  if (typeof settings.voicePersona === 'string' && settings.voicePersona.trim()) {
    patch.voicePersona = truncateUtf8Bytes(settings.voicePersona.trim(), 38);
  }
  if (typeof settings.geminiVoice === 'string' && settings.geminiVoice.trim()) {
    patch.geminiVoice = truncateUtf8Bytes(settings.geminiVoice.trim(), 38);
  }
  if (settings.voiceLanguage === 'auto' || settings.voiceLanguage === 'id-ID' || settings.voiceLanguage === 'en-US') {
    patch.voiceLanguage = settings.voiceLanguage;
  }
  if (
    settings.speechSpeed === '0.75x' ||
    settings.speechSpeed === '1x' ||
    settings.speechSpeed === '1.25x' ||
    settings.speechSpeed === '1.5x'
  ) {
    patch.speechSpeed = settings.speechSpeed;
  }
  if (typeof settings.saveChatHistory === 'boolean') {
    patch.saveChatHistory = settings.saveChatHistory;
  }
  if (typeof settings.memoryEnabled === 'boolean') {
    patch.memoryEnabled = settings.memoryEnabled;
  }
  if (typeof settings.autoMemoryExtraction === 'boolean') {
    patch.autoMemoryExtraction = settings.autoMemoryExtraction;
  }
  if (typeof settings.userBio === 'string') {
    patch.userBio = truncateUtf8Bytes(settings.userBio.trim(), 1950);
  }
  if (typeof settings.responsePreferences === 'string') {
    patch.responsePreferences = truncateUtf8Bytes(settings.responsePreferences.trim(), 1950);
  }
  if (typeof settings.memorySummary === 'string') {
    patch.memorySummary = truncateUtf8Bytes(settings.memorySummary.trim(), 7800);
  }
  if (typeof settings.memorySummaryUpdatedAt === 'string' && settings.memorySummaryUpdatedAt.trim()) {
    patch.memorySummaryUpdatedAt = truncateUtf8Bytes(settings.memorySummaryUpdatedAt.trim(), 58);
  }
  return patch;
}

// Subscribe to live cross-platform synced user settings (Web <-> Android)
export function subscribeUserSettingsSync(
  userId: string,
  onUpdate: (patch: Partial<UserSettings>, source: string) => void,
  onError?: (error: any) => void
) {
  if (!userId || !auth.currentUser?.uid || auth.currentUser.uid !== userId) {
    return () => {};
  }
  const docPath = `users/${userId}/sync/settings`;
  const docRef = doc(db, 'users', userId, 'sync', 'settings');

  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() as Record<string, any>;
      const patch: Partial<UserSettings> = {};
      if (typeof d.username === 'string') patch.username = d.username;
      if (d.language === 'Indonesia' || d.language === 'English') patch.language = d.language;
      if (typeof d.tone === 'string') patch.tone = d.tone as UserSettings['tone'];
      if (typeof d.languageStyle === 'string') {
        patch.languageStyle = d.languageStyle as UserSettings['languageStyle'];
      }
      if (typeof d.customPrompt === 'string') patch.customPrompt = d.customPrompt;
      if (typeof d.theme === 'string') patch.theme = d.theme;
      if (typeof d.accentColor === 'string') patch.accentColor = d.accentColor as UserSettings['accentColor'];
      if (typeof d.darkMode === 'boolean') patch.darkMode = d.darkMode;
      if (d.fontSize === 'kecil' || d.fontSize === 'normal' || d.fontSize === 'besar') {
        patch.fontSize = d.fontSize;
      }
      if (typeof d.enterToSend === 'boolean') patch.enterToSend = d.enterToSend;
      if (typeof d.webSearchDefault === 'boolean') patch.webSearchDefault = d.webSearchDefault;
      if (typeof d.homepageSuggestions === 'boolean') patch.homepageSuggestions = d.homepageSuggestions;
      if (typeof d.voiceEnabled === 'boolean') {
        patch.voiceEnabled = d.voiceEnabled;
        patch.voiceResponses = d.voiceEnabled;
      }
      if (typeof d.voicePersona === 'string') {
        patch.voicePersona = d.voicePersona as UserSettings['voicePersona'];
      }
      if (typeof d.geminiVoice === 'string') {
        patch.geminiVoice = d.geminiVoice as UserSettings['geminiVoice'];
      }
      if (d.voiceLanguage === 'auto' || d.voiceLanguage === 'id-ID' || d.voiceLanguage === 'en-US') {
        patch.voiceLanguage = d.voiceLanguage;
      }
      if (
        d.speechSpeed === '0.75x' ||
        d.speechSpeed === '1x' ||
        d.speechSpeed === '1.25x' ||
        d.speechSpeed === '1.5x'
      ) {
        patch.speechSpeed = d.speechSpeed;
      }
      if (typeof d.saveChatHistory === 'boolean') patch.saveChatHistory = d.saveChatHistory;
      if (typeof d.memoryEnabled === 'boolean') patch.memoryEnabled = d.memoryEnabled;
      if (typeof d.autoMemoryExtraction === 'boolean') patch.autoMemoryExtraction = d.autoMemoryExtraction;
      if (typeof d.userBio === 'string') patch.userBio = d.userBio;
      if (typeof d.responsePreferences === 'string') patch.responsePreferences = d.responsePreferences;
      if (typeof d.memorySummary === 'string') patch.memorySummary = d.memorySummary;
      if (typeof d.memorySummaryUpdatedAt === 'string') {
        patch.memorySummaryUpdatedAt = d.memorySummaryUpdatedAt;
      }

      if (Object.keys(patch).length > 0) {
        onUpdate(patch, typeof d.source === 'string' ? d.source : 'backend');
      }
    },
    (error) => {
      onError?.(error);
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (handledErr) {
        console.warn('User settings sync subscription fallback:', handledErr);
      }
    }
  );
}

// Persist user settings to shared Firestore sync doc (enforces firestore.rules invariants)
export async function saveUserSettingsToCloud(
  userId: string,
  settings: Partial<UserSettings>,
  source: 'web' | 'android' | 'backend' = 'web'
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || effectiveUid !== userId) return;

  const docPath = `users/${userId}/sync/settings`;
  const docRef = doc(db, 'users', userId, 'sync', 'settings');
  const patch = buildSyncSettingsPatch(settings);

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      const existingData = existing.data() || {};
      const hasChanges = Object.entries(patch).some(([k, v]) => existingData[k] !== v);
      if (!hasChanges) return;
      await updateDoc(docRef, {
        ...patch,
        source,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: 'settings',
        userId: effectiveUid,
        source,
        ...patch,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    if (errMessage.includes('offline') || errMessage.includes('unavailable')) {
      return;
    }
    try {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    } catch (handledErr) {
      console.warn('saveUserSettingsToCloud warning:', handledErr);
    }
  }
}

// ============================================================================
// Cloud-Synchronized User Long-Term Memories (/users/{userId}/memories/{memoryId})
// ============================================================================

const VALID_MEMORY_CATEGORIES = new Set<UserMemory['category']>([
  'personal',
  'preferences',
  'work',
  'goals',
  'other',
]);

function mapUserMemoryDoc(docSnap: QueryDocumentSnapshot<DocumentData>): UserMemory {
  const d = docSnap.data() || {};
  const rawCat = String(d.category || 'personal').toLowerCase() as UserMemory['category'];
  const category: UserMemory['category'] = VALID_MEMORY_CATEGORIES.has(rawCat)
    ? rawCat
    : 'personal';
  const updatedAtDate =
    d.updatedAt && typeof d.updatedAt.toDate === 'function' ? d.updatedAt.toDate() : null;
  const createdAtDate =
    d.createdAt && typeof d.createdAt.toDate === 'function' ? d.createdAt.toDate() : null;
  const timestamp =
    (typeof d.updatedAtIso === 'string' && d.updatedAtIso) ||
    (updatedAtDate ? updatedAtDate.toISOString() : '') ||
    (typeof d.createdAtIso === 'string' && d.createdAtIso) ||
    (createdAtDate ? createdAtDate.toISOString() : '') ||
    new Date().toISOString();

  return {
    id: String(d.id || docSnap.id),
    text: String(d.text || '').trim(),
    category,
    source: d.source === 'manual' ? 'manual' : 'auto',
    timestamp,
    updatedAtIso: typeof d.updatedAtIso === 'string' ? d.updatedAtIso : timestamp,
    lastMentionedAt: typeof d.lastMentionedAt === 'string' ? d.lastMentionedAt : timestamp,
    importance:
      typeof d.importance === 'number'
        ? Math.min(5, Math.max(1, Math.round(d.importance)))
        : 3,
    confidence:
      typeof d.confidence === 'number'
        ? Math.min(1, Math.max(0.1, d.confidence))
        : 0.9,
    reinforcementCount:
      typeof d.reinforcementCount === 'number'
        ? Math.min(1000, Math.max(1, Math.round(d.reinforcementCount)))
        : 1,
    tags: Array.isArray(d.tags)
      ? d.tags.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8)
      : undefined,
  };
}

function buildUserMemoryPayloads(userId: string, memory: UserMemory) {
  const safeId =
    String(memory.id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128) || generateId('mem');
  const cleanText = truncateUtf8Bytes(String(memory.text || '').trim(), 960);
  const category: UserMemory['category'] = VALID_MEMORY_CATEGORIES.has(memory.category)
    ? memory.category
    : 'personal';
  const source: 'manual' | 'auto' = memory.source === 'manual' ? 'manual' : 'auto';
  const importance = Math.min(5, Math.max(1, Math.round(Number(memory.importance ?? 3))));
  const confidence = Math.min(1, Math.max(0.1, Number(memory.confidence ?? 0.9)));
  const reinforcementCount = Math.min(
    1000,
    Math.max(1, Math.round(Number(memory.reinforcementCount ?? 1)))
  );
  const tags = Array.isArray(memory.tags)
    ? memory.tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => truncateUtf8Bytes(t.trim().toLowerCase(), 30))
        .slice(0, 8)
    : [];
  const nowIso = new Date().toISOString().slice(0, 58);
  const createdAtIso = String(memory.timestamp || nowIso).slice(0, 58);
  const updatedAtIso = String(memory.updatedAtIso || memory.timestamp || nowIso).slice(0, 58);
  const lastMentionedAt = String(memory.lastMentionedAt || updatedAtIso).slice(0, 58);

  const createPayload: Record<string, any> = {
    id: safeId,
    userId,
    text: cleanText,
    category,
    source,
    importance,
    confidence,
    reinforcementCount,
    tags,
    lastMentionedAt,
    createdAtIso,
    updatedAtIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const updatePayload: Record<string, any> = {
    text: cleanText,
    category,
    source,
    importance,
    confidence,
    reinforcementCount,
    tags,
    lastMentionedAt,
    updatedAtIso,
    updatedAt: serverTimestamp(),
  };

  return { safeId, cleanText, createPayload, updatePayload };
}

export function subscribeUserMemories(
  userId: string,
  onUpdate: (memories: UserMemory[]) => void,
  onError?: (error: any) => void,
  maxLimit: number = 100
) {
  if (!userId || !auth.currentUser?.uid || auth.currentUser.uid !== userId) {
    return () => {};
  }

  const collPath = `users/${userId}/memories`;
  const safeLimit = Math.min(150, Math.max(20, maxLimit));
  let active = true;
  let innerUnsub: (() => void) | null = null;

  const attachListener = (ordered: boolean) => {
    const q = ordered
      ? query(
          collection(db, 'users', userId, 'memories'),
          where('userId', '==', userId),
          orderBy('updatedAt', 'desc'),
          limit(safeLimit)
        )
      : query(
          collection(db, 'users', userId, 'memories'),
          where('userId', '==', userId),
          limit(safeLimit)
        );

    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const items = snapshot.docs
          .map((d) => mapUserMemoryDoc(d))
          .filter((m) => m.text.length > 0);
        items.sort((a, b) =>
          String(b.updatedAtIso || b.timestamp).localeCompare(String(a.updatedAtIso || a.timestamp))
        );
        onUpdate(items);
      },
      (error) => {
        if (!active) return;
        const errCode = String((error as any)?.code || '').toLowerCase();
        if (ordered && errCode === 'failed-precondition') {
          try {
            innerUnsub?.();
          } catch {}
          attachListener(false);
          return;
        }
        onError?.(error);
        try {
          handleFirestoreError(error, OperationType.LIST, collPath);
        } catch (handledErr) {
          console.warn('User memories subscription notice:', handledErr);
        }
      }
    );
  };

  attachListener(true);

  return () => {
    active = false;
    try {
      innerUnsub?.();
    } catch {}
  };
}

export async function saveUserMemoryToCloud(
  userId: string,
  memory: UserMemory
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || effectiveUid !== userId) return;

  const { safeId, cleanText, createPayload, updatePayload } = buildUserMemoryPayloads(userId, memory);
  if (!cleanText || !isValidDocId(safeId)) return;

  const docPath = `users/${userId}/memories/${safeId}`;
  const docRef = doc(db, 'users', userId, 'memories', safeId);

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      const d = existing.data() || {};
      const existingTags = Array.isArray(d.tags) ? d.tags.join('|') : '';
      const nextTags = Array.isArray(updatePayload.tags) ? updatePayload.tags.join('|') : '';
      const hasChanges =
        d.text !== updatePayload.text ||
        d.category !== updatePayload.category ||
        d.source !== updatePayload.source ||
        Number(d.importance ?? 3) !== updatePayload.importance ||
        Number(d.reinforcementCount ?? 1) !== updatePayload.reinforcementCount ||
        existingTags !== nextTags ||
        d.lastMentionedAt !== updatePayload.lastMentionedAt;
      if (!hasChanges) return;
      await updateDoc(docRef, updatePayload);
    } else {
      await setDoc(docRef, createPayload);
    }
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    if (errMessage.includes('offline') || errMessage.includes('unavailable')) {
      return;
    }
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch (handledErr) {
      console.warn('saveUserMemoryToCloud warning:', handledErr);
    }
  }
}

export async function batchSyncUserMemoriesToCloud(
  userId: string,
  memories: UserMemory[]
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || effectiveUid !== userId || memories.length === 0) return;

  const collPath = `users/${userId}/memories`;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'users', userId, 'memories'), where('userId', '==', userId), limit(150))
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const toCreate = memories
      .map((mem) => buildUserMemoryPayloads(userId, mem))
      .filter((p) => p.cleanText.length > 0 && isValidDocId(p.safeId) && !existingIds.has(p.safeId));

    for (let i = 0; i < toCreate.length; i += 350) {
      const batch = writeBatch(db);
      for (const item of toCreate.slice(i, i + 350)) {
        batch.set(doc(db, 'users', userId, 'memories', item.safeId), item.createPayload);
      }
      await batch.commit();
    }
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    if (errMessage.includes('offline') || errMessage.includes('unavailable')) {
      return;
    }
    try {
      handleFirestoreError(error, OperationType.WRITE, collPath);
    } catch (handledErr) {
      console.warn('batchSyncUserMemoriesToCloud warning:', handledErr);
    }
  }
}

export async function deleteUserMemoryFromCloud(
  userId: string,
  memoryId: string
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || effectiveUid !== userId) return;

  const safeId = String(memoryId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!isValidDocId(safeId)) return;

  const docPath = `users/${userId}/memories/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'memories', safeId));
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    if (errMessage.includes('offline') || errMessage.includes('unavailable')) {
      return;
    }
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch (handledErr) {
      console.warn('deleteUserMemoryFromCloud warning:', handledErr);
    }
  }
}

export async function clearUserMemoriesFromCloud(userId: string): Promise<void> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || effectiveUid !== userId) return;

  const collPath = `users/${userId}/memories`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', userId, 'memories'), where('userId', '==', userId), limit(200))
    );
    if (snap.empty) return;
    for (let i = 0; i < snap.docs.length; i += 350) {
      const batch = writeBatch(db);
      for (const docItem of snap.docs.slice(i, i + 350)) {
        batch.delete(docItem.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    if (errMessage.includes('offline') || errMessage.includes('unavailable')) {
      return;
    }
    try {
      handleFirestoreError(error, OperationType.DELETE, collPath);
    } catch (handledErr) {
      console.warn('clearUserMemoriesFromCloud warning:', handledErr);
    }
  }
}

export type BridgeSyncDirection =
  | 'bidirectional'
  | 'web-to-android'
  | 'android-to-web'
  | 'web_to_android'
  | 'android_to_web';

// Trigger Shared Backend two-way bridge between Website DB and Android DB
export async function syncWithAndroidBridge(
  options: BridgeSyncDirection | { direction?: BridgeSyncDirection; conversationId?: string; limit?: number } = 'bidirectional'
): Promise<Record<string, any> | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;

  const rawDirection = typeof options === 'string' ? options : options?.direction || 'bidirectional';
  const normalizedDirection =
    rawDirection === 'web_to_android'
      ? 'web-to-android'
      : rawDirection === 'android_to_web'
      ? 'android-to-web'
      : rawDirection;
  const conversationId =
    typeof options === 'object' && options?.conversationId ? options.conversationId : undefined;
  const syncLimit =
    typeof options === 'object' && typeof options?.limit === 'number' ? options.limit : 25;

  try {
    const idToken = await currentUser.getIdToken();
    if (!idToken) return null;

    const response = await fetch('/api/sync/bridge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        direction: normalizedDirection,
        limit: syncLimit,
        ...(conversationId ? { conversationId } : {}),
      }),
    });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, any>;
  } catch {
    return null;
  }
}

export async function propagateSyncDeletion(params: {
  conversations?: string[];
  messages?: Array<{ conversationId: string; messageId: string }>;
  library?: string[];
}): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser) return false;

  const conversations = (params.conversations || []).filter((id) => isValidDocId(id));
  const messages = (params.messages || []).filter(
    (m) => isValidDocId(m?.conversationId) && isValidDocId(m?.messageId)
  );
  const library = (params.library || []).filter((id) => isValidDocId(id));
  if (conversations.length === 0 && messages.length === 0 && library.length === 0) {
    return true;
  }

  try {
    const idToken = await currentUser.getIdToken();
    if (!idToken) return false;
    const response = await fetch('/api/sync/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        source: 'web',
        ...(conversations.length > 0 ? { conversations } : {}),
        ...(messages.length > 0 ? { messages } : {}),
        ...(library.length > 0 ? { library } : {}),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function clearSyncTombstones(params: {
  conversations?: string[];
  messages?: Array<{ conversationId: string; messageId: string }>;
  library?: string[];
}): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser) return false;

  const conversations = (params.conversations || []).filter((id) => isValidDocId(id));
  const messages = (params.messages || []).filter(
    (m) => isValidDocId(m?.conversationId) && isValidDocId(m?.messageId)
  );
  const library = (params.library || []).filter((id) => isValidDocId(id));
  if (conversations.length === 0 && messages.length === 0 && library.length === 0) {
    return true;
  }

  try {
    const idToken = await currentUser.getIdToken();
    if (!idToken) return false;
    const response = await fetch('/api/sync/tombstones/clear', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        source: 'web',
        ...(conversations.length > 0 ? { conversations } : {}),
        ...(messages.length > 0 ? { messages } : {}),
        ...(library.length > 0 ? { library } : {}),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export interface RealtimeSyncEvent {
  type: string;
  source?: string;
  direction?: string;
  scopes?: string[];
  summary?: Record<string, number>;
  timestamp?: string;
}

export function connectRealtimeSyncSocket(
  onSyncEvent: (event: RealtimeSyncEvent) => void
): { notifySync: (scopes: string[]) => void; close: () => void } {
  let closed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let ready = false;

  const cleanupSocket = () => {
    ready = false;
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {}
      ws = null;
    }
  };

  const connect = async () => {
    if (closed || typeof window === 'undefined') return;
    const currentUser = auth.currentUser;
    if (!currentUser) return;

    let idToken = '';
    try {
      idToken = await currentUser.getIdToken();
    } catch {}
    if (!idToken || closed) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/api/sync-ws`;

    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }

    ws.onopen = () => {
      if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'auth', authToken: idToken, platform: 'web' }));
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data || '{}'));
        if (parsed?.type === 'sync_ready') {
          ready = true;
          return;
        }
        if (parsed?.type === 'sync_event') {
          onSyncEvent(parsed as RealtimeSyncEvent);
        }
      } catch {}
    };

    ws.onclose = () => {
      cleanupSocket();
      if (!closed && auth.currentUser) {
        reconnectTimer = setTimeout(() => {
          connect();
        }, 5000);
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect cleanly
    };
  };

  connect();

  return {
    notifySync: (scopes: string[]) => {
      if (closed || !ws || ws.readyState !== WebSocket.OPEN || !ready) return;
      try {
        ws.send(JSON.stringify({ type: 'notify_sync', scopes }));
      } catch {}
    },
    close: () => {
      closed = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      cleanupSocket();
    },
  };
}

export interface RtdbSyncPulse {
  source: string;
  scopes: string[];
  conversationId?: string;
  updatedAt: number;
}

const rtdbDeniedUids = new Set<string>();

function isRtdbPermissionDeniedError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const code = String((err as any)?.code || '').toLowerCase();
  return (
    code.includes('permission_denied') ||
    code.includes('permission-denied') ||
    msg.includes('permission_denied') ||
    msg.includes('permission denied') ||
    msg.includes('izin ditolak') ||
    msg.includes('client doesn\'t have permission') ||
    msg.includes('tidak memiliki izin')
  );
}

export async function publishRtdbSyncPulse(
  userId: string,
  params: { scopes: string[]; conversationId?: string }
): Promise<void> {
  const effectiveUid = auth.currentUser?.uid;
  if (!rtdb || !effectiveUid || effectiveUid !== userId || rtdbDeniedUids.has(userId)) return;

  const cleanScopes = Array.isArray(params.scopes)
    ? params.scopes.filter((s) => typeof s === 'string' && s.length > 0).slice(0, 10)
    : ['conversations', 'messages'];

  try {
    await rtdbSet(rtdbRef(rtdb, `maria_sync/${userId}/pulse`), {
      source: 'web',
      scopes: cleanScopes,
      ...(isValidDocId(params.conversationId) ? { conversationId: params.conversationId } : {}),
      updatedAt: rtdbServerTimestamp(),
    });
  } catch (err) {
    if (isRtdbPermissionDeniedError(err)) {
      rtdbDeniedUids.add(userId);
      return;
    }
    // Non-fatal if RTDB is offline or unavailable
    console.info('RTDB sync pulse skipped:', (err as any)?.message || 'unavailable');
  }
}

export function subscribeRtdbSyncPulse(
  userId: string,
  onRemotePulse: (pulse: RtdbSyncPulse) => void
): () => void {
  const effectiveUid = auth.currentUser?.uid;
  if (!rtdb || !effectiveUid || effectiveUid !== userId || rtdbDeniedUids.has(userId)) {
    return () => {};
  }

  let initialized = false;
  let lastSeenUpdatedAt = 0;
  let detached = false;
  let unsub: (() => void) | null = null;

  try {
    const pulseRef = rtdbRef(rtdb, `maria_sync/${userId}/pulse`);
    unsub = onValue(
      pulseRef,
      (snapshot) => {
        if (detached) return;
        const val = snapshot.val();
        if (!val || typeof val !== 'object') {
          initialized = true;
          return;
        }
        const updatedAt = typeof val.updatedAt === 'number' ? val.updatedAt : Date.now();
        if (!initialized) {
          initialized = true;
          lastSeenUpdatedAt = updatedAt;
          return;
        }
        if (updatedAt <= lastSeenUpdatedAt) return;
        lastSeenUpdatedAt = updatedAt;

        const source = typeof val.source === 'string' ? val.source : 'android';
        if (source === 'web') return;

        const scopes = Array.isArray(val.scopes)
          ? val.scopes.filter((s: unknown): s is string => typeof s === 'string').slice(0, 10)
          : ['conversations', 'messages'];

        onRemotePulse({
          source,
          scopes,
          ...(isValidDocId(val.conversationId) ? { conversationId: val.conversationId } : {}),
          updatedAt,
        });
      },
      (err) => {
        if (isRtdbPermissionDeniedError(err)) {
          rtdbDeniedUids.add(userId);
          detached = true;
          try {
            unsub?.();
          } catch {}
          console.info(
            'RTDB sync pulse menunggu aturan izin di Firebase Console; menggunakan WebSocket & Firestore real-time sync.'
          );
          return;
        }
        console.info('RTDB sync pulse notice:', (err as any)?.message || 'unavailable');
      }
    );

    if (detached) {
      try {
        unsub?.();
      } catch {}
      return () => {};
    }

    return () => {
      detached = true;
      try {
        unsub?.();
      } catch {}
    };
  } catch {
    return () => {};
  }
}
