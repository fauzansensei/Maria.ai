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
  limitToLast,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase.ts';
import { Conversation, Message, AiMode, UserProfile, UserSettings } from '../types/index.ts';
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

// Subscribe to User Conversations
export function subscribeConversations(
  userId: string,
  onUpdate: (conversations: Conversation[]) => void,
  onError?: (error: any) => void
) {
  const collPath = 'conversations';
  let active = true;
  let innerUnsub: (() => void) | null = null;

  const mapSnapshot = (snapshot: any): Conversation[] => {
    const convs: Conversation[] = [];
    for (const docSnap of snapshot.docs) {
      try {
        const data = docSnap.data();
        convs.push({
          id: docSnap.id,
          userId: data.userId,
          title: data.title || 'Percakapan Tanpa Judul',
          model: data.model || 'gemini-3.5-flash',
          mode: (data.mode as AiMode) || 'general',
          createdAt: data.createdAt ?? data.timestamp ?? null,
          updatedAt: data.updatedAt ?? data.createdAt ?? data.timestamp ?? null,
        });
      } catch {
        // Skip malformed doc without dropping other conversations
      }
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
          limit(1000)
        )
      : query(
          collection(db, collPath),
          where('userId', '==', userId),
          limit(1000)
        );

    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        if (!ordered && snapshot.docs.length >= 1000) {
          try {
            innerUnsub?.();
          } catch {}
          attachListener(true);
          return;
        }
        onUpdate(mapSnapshot(snapshot));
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

  attachListener(false);

  return () => {
    active = false;
    try {
      innerUnsub?.();
    } catch {}
  };
}

// Create a new conversation
export async function createConversation(
  userId: string,
  title: string,
  mode: AiMode = 'general',
  model: string = 'gemini-3.5-flash'
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || (userId && effectiveUid !== userId)) {
    return '';
  }
  const convId = generateId('conv');
  const path = `conversations/${convId}`;

  try {
    const docRef = doc(db, 'conversations', convId);
    await setDoc(docRef, {
      id: convId,
      userId: effectiveUid,
      title: truncateUtf8Bytes((title || 'Percakapan Baru').trim(), 190) || 'Percakapan Baru',
      model: truncateUtf8Bytes(model || 'gemini-3.5-flash', 90),
      mode: truncateUtf8Bytes(mode || 'general', 45),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return '';
  }
}

// Update conversation title or updatedAt
export async function updateConversation(
  convId: string,
  updates: Partial<Pick<Conversation, 'title' | 'mode' | 'model'>>
): Promise<void> {
  const path = `conversations/${convId}`;
  try {
    const docRef = doc(db, 'conversations', convId);
    await updateDoc(docRef, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Delete conversation and messages
export async function deleteConversation(convId: string, userId?: string): Promise<void> {
  const path = `conversations/${convId}`;
  try {
    // Attempt to delete child messages if accessible without failing the main conversation deletion
    try {
      const msgQuery = userId
        ? query(collection(db, 'conversations', convId, 'messages'), where('userId', '==', userId))
        : query(collection(db, 'conversations', convId, 'messages'));
      const msgSnaps = await getDocs(msgQuery);
      for (const msgDoc of msgSnaps.docs) {
        await deleteDoc(msgDoc.ref).catch(() => {});
      }
    } catch (cleanErr) {
      console.warn('Child message cleanup non-fatal warning:', cleanErr);
    }

    // Delete conversation document
    await deleteDoc(doc(db, 'conversations', convId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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
  };
}

// Subscribe to conversation messages
export function subscribeMessages(
  convId: string,
  onUpdate: (messages: Message[]) => void,
  onError?: (error: any) => void
) {
  if (!convId || convId === 'guest_conv' || !auth.currentUser?.uid) {
    return () => {};
  }
  const collPath = `conversations/${convId}/messages`;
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
    return messages.sort(
      (a, b) => getSortableTimestampMs(a.createdAt) - getSortableTimestampMs(b.createdAt)
    );
  };

  const attachListener = (ordered: boolean) => {
    const q = ordered
      ? query(
          collection(db, 'conversations', convId, 'messages'),
          orderBy('createdAt', 'asc'),
          limitToLast(1000)
        )
      : query(
          collection(db, 'conversations', convId, 'messages'),
          limit(1000)
        );

    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        if (!ordered && snapshot.docs.length >= 1000) {
          try {
            innerUnsub?.();
          } catch {}
          attachListener(true);
          return;
        }
        onUpdate(mapSnapshot(snapshot));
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
          console.warn('Message subscription fallback active:', handledErr);
        }
      }
    );
  };

  attachListener(false);

  return () => {
    active = false;
    try {
      innerUnsub?.();
    } catch {}
  };
}

// Add a single message turn
export async function addMessage(
  convId: string,
  userId: string,
  message: {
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
  }
): Promise<string> {
  const effectiveUid = auth.currentUser?.uid;
  if (!effectiveUid || !convId || convId === 'guest_conv' || (userId && effectiveUid !== userId)) {
    return '';
  }
  const messageId = generateId('msg');
  const path = `conversations/${convId}/messages/${messageId}`;
  const docRef = doc(db, 'conversations', convId, 'messages', messageId);

  const dataToSave: any = {
    id: messageId,
    conversationId: convId,
    userId: effectiveUid,
    role: message.role,
    content: truncateUtf8Bytes(message.content || '', 48000), // Enforce UTF-8 byte schema limit
    createdAt: serverTimestamp(),
  };

  if (message.model) {
    dataToSave.model = truncateUtf8Bytes(String(message.model), 96);
  }
  if (message.mode) {
    dataToSave.mode = truncateUtf8Bytes(String(message.mode), 48);
  }
  if (message.imageUri && message.imageUri.length <= 5000) {
    const safeImg = truncateUtf8Bytes(message.imageUri, 4900);
    if (safeImg === message.imageUri) {
      dataToSave.imageUri = safeImg;
    }
  }
  if (message.videoUri && message.videoUri.length <= 5000) {
    const safeVid = truncateUtf8Bytes(message.videoUri, 4900);
    if (safeVid === message.videoUri) {
      dataToSave.videoUri = safeVid;
    }
  }
  if (message.thinkingProcess) {
    dataToSave.thinkingProcess = truncateUtf8Bytes(message.thinkingProcess, 48000);
  }
  if (message.audioUri && message.audioUri.length <= 48000) {
    const safeAudio = truncateUtf8Bytes(message.audioUri, 48000);
    if (safeAudio === message.audioUri) {
      dataToSave.audioUri = safeAudio;
    }
  }

  if (message.attachments && Array.isArray(message.attachments) && message.attachments.length > 0) {
    // Sanitize attachments: preserve lightweight previewUrl & remote HTTPS/fileUri links while staying within Firestore 1MB limit
    let remainingInlineBudget = 600000;
    dataToSave.attachments = message.attachments.slice(0, 10).map((a) => {
      const mimeType = truncateUtf8Bytes(String(a.mimeType || 'image/jpeg'), 64);
      let safePreview = '';
      if (typeof a.previewUrl === 'string' && a.previewUrl) {
        if (a.previewUrl.length <= 200000 && a.previewUrl.length <= remainingInlineBudget) {
          safePreview = a.previewUrl;
          if (a.previewUrl.startsWith('data:')) {
            remainingInlineBudget -= a.previewUrl.length;
          }
        }
      } else if (typeof a.base64Data === 'string' && a.base64Data && a.base64Data.length <= 140000 && a.base64Data.length <= remainingInlineBudget) {
        safePreview = `data:${mimeType};base64,${a.base64Data}`;
        remainingInlineBudget -= safePreview.length;
      }

      const safeOriginalUrl =
        typeof a.originalUrl === 'string' && /^https?:\/\//i.test(a.originalUrl) && a.originalUrl.length <= 4000
          ? a.originalUrl
          : undefined;
      const safeFileUri =
        typeof a.fileUri === 'string' && a.fileUri.length <= 4000
          ? a.fileUri
          : undefined;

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
        ...(typeof a.duration === 'number' && Number.isFinite(a.duration) ? { duration: Math.max(0, Math.round(a.duration * 10) / 10) } : {}),
        ...(Array.isArray(a.waveform)
          ? { waveform: a.waveform.slice(0, 64).map((n: unknown) => Math.max(0.05, Math.min(1, Number(n) || 0.2))) }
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

  // Ensure parent conversation exists and belongs to caller before creating child message
  const convPath = `conversations/${convId}`;
  const convRef = doc(db, 'conversations', convId);
  let parentReady = false;
  try {
    await updateDoc(convRef, {
      updatedAt: serverTimestamp(),
    });
    parentReady = true;
  } catch (touchError: any) {
    const touchCode = String(touchError?.code || '').toLowerCase();
    const touchMsg = String(touchError?.message || '').toLowerCase();
    const mayBeMissingParent =
      touchCode === 'not-found' ||
      touchCode === 'permission-denied' ||
      touchMsg.includes('no document to update') ||
      touchMsg.includes('missing or insufficient permissions');

    if (mayBeMissingParent) {
      try {
        const fallbackTitle =
          truncateUtf8Bytes((message.content || '').trim(), 60) || 'Percakapan';
        await setDoc(convRef, {
          id: convId,
          userId: effectiveUid,
          title: fallbackTitle,
          model: truncateUtf8Bytes(String(message.model || 'gemini-3.5-flash'), 96),
          mode: truncateUtf8Bytes(String(message.mode || 'general'), 48),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        parentReady = true;
      } catch (recreateErr) {
        handleFirestoreError(recreateErr, OperationType.CREATE, convPath);
        return '';
      }
    } else {
      handleFirestoreError(touchError, OperationType.UPDATE, convPath);
      return '';
    }
  }

  if (!parentReady) return '';

  try {
    await setDoc(docRef, dataToSave);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return '';
  }

  return messageId;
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

// Fetch all messages for any conversation one-time (used when archiving chats)
export async function getConversationMessages(convId: string): Promise<Message[]> {
  const collPath = `conversations/${convId}/messages`;
  const mapDocs = (docs: any[]): Message[] => {
    const out: Message[] = [];
    for (const docSnap of docs) {
      try {
        out.push(normalizeFirestoreMessage(docSnap.id, convId, docSnap.data()));
      } catch {}
    }
    return out.sort(
      (a, b) => getSortableTimestampMs(a.createdAt) - getSortableTimestampMs(b.createdAt)
    );
  };

  try {
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('createdAt', 'asc'),
      limitToLast(1000)
    );
    const snap = await getDocs(q);
    return mapDocs(snap.docs);
  } catch (error: any) {
    const errCode = String(error?.code || '').toLowerCase();
    if (errCode === 'failed-precondition') {
      try {
        const fallbackSnap = await getDocs(
          query(collection(db, 'conversations', convId, 'messages'), limit(1000))
        );
        return mapDocs(fallbackSnap.docs);
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, collPath);
        return [];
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

// Subscribe to User Library Items & Archived Chats
export function subscribeLibraryItems(
  userId: string,
  onUpdate: (items: LibraryItem[]) => void,
  onError?: (error: any) => void
) {
  const collPath = `users/${userId}/library`;
  const q = query(collection(db, 'users', userId, 'library'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: LibraryItem[] = snapshot.docs.map((docSnap) => {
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
      });
      items.sort((a, b) =>
        String(b.updatedAtIso || b.createdAtIso).localeCompare(String(a.updatedAtIso || a.createdAtIso))
      );
      onUpdate(items);
    },
    (error) => {
      onError?.(error);
      try {
        handleFirestoreError(error, OperationType.LIST, collPath);
      } catch (handledErr) {
        console.warn('Library subscription fallback active:', handledErr);
      }
    }
  );
}

// Persist or update a Library Item (image or archived chat snapshot) in Firestore
export async function saveLibraryItemToCloud(
  userId: string,
  item: LibraryItem
): Promise<void> {
  const safeId = String(item.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `users/${userId}/library/${safeId}`;
  const docRef = doc(db, 'users', userId, 'library', safeId);
  const cleanPreview =
    item.previewUrl && item.previewUrl.length <= 210000 ? item.previewUrl : undefined;
  const cleanArchivedMessages =
    item.kind === 'chat' ? sanitizeArchivedMessagesForFirestore(item.archivedMessages) : undefined;
  const safeTitle = (item.title || '').trim().slice(0, 200) || 'Item Pustaka';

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
      await updateDoc(docRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return;
  }

  try {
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

    await setDoc(docRef, createPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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

// Restore an archived conversation snapshot back into active Cloud Firestore conversations
export async function restoreArchivedConversation(
  userId: string,
  archivedItem: LibraryItem
): Promise<string> {
  const mode = (archivedItem.mode as AiMode) || 'general';
  const model = archivedItem.model || 'gemini-3.5-flash';
  const newConvId = await createConversation(userId, archivedItem.title || 'Percakapan Dipulihkan', mode, model);

  const msgs = archivedItem.archivedMessages || [];
  for (const m of msgs) {
    await addMessage(newConvId, userId, {
      role: m.role,
      content: m.content || '',
      model: m.model,
      mode: m.mode,
      imageUri: m.imageUri,
      attachments: m.attachments,
      groundingLinks: m.groundingLinks,
    });
  }
  return newConvId;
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




