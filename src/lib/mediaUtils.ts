// Media & File utilities for upload, thumbnail generation, base64 conversions, and full-resolution IndexedDB caching
import { authFetch } from './security.ts';

export function formatBytes(bytes: number, decimals: number = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getMediaType(file: File): 'image' | 'video' | 'audio' | 'file' {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

export function extractBase64(dataUrl: string): string {
  const parts = dataUrl.split(',');
  return parts.length > 1 ? parts[1] : dataUrl;
}

// In-memory store for 100% original uncompressed media data URLs / object URLs during session
const originalMediaCache = new Map<string, string>();

export function storeOriginalMedia(id: string, url: string) {
  if (originalMediaCache.size > 300) {
    const firstKey = originalMediaCache.keys().next().value;
    if (firstKey) originalMediaCache.delete(firstKey);
  }
  originalMediaCache.set(id, url);
}

export function getOriginalMedia(id: string): string | undefined {
  return originalMediaCache.get(id);
}

// In-memory store for 100% original base64 media strings so full video/image data is never lost across turns
const base64MediaCache = new Map<string, string>();

export function storeMediaBase64(key: string, base64: string): void {
  if (!key || !base64) return;
  if (base64MediaCache.size > 250) {
    const firstKey = base64MediaCache.keys().next().value;
    if (firstKey) base64MediaCache.delete(firstKey);
  }
  base64MediaCache.set(key, base64);
}

export function getMediaBase64(key: string): string | undefined {
  if (!key) return undefined;
  return base64MediaCache.get(key);
}

// In-memory store for raw File/Blob objects & Gemini fileUris so large videos never need 33% heavier base64 JSON payloads
const originalFileCache = new Map<string, Blob>();
const mediaFileUriCache = new Map<string, string>();

export function storeOriginalFile(key: string, file: Blob): void {
  if (!key || !file) return;
  if (originalFileCache.size > 100) {
    const firstKey = originalFileCache.keys().next().value;
    if (firstKey) originalFileCache.delete(firstKey);
  }
  originalFileCache.set(key, file);
}

export function getOriginalFile(key: string): Blob | undefined {
  if (!key) return undefined;
  return originalFileCache.get(key);
}

export function storeMediaFileUri(key: string, fileUri: string): void {
  if (!key || !fileUri) return;
  mediaFileUriCache.set(key, fileUri);
}

export function getMediaFileUri(key: string): string | undefined {
  if (!key) return undefined;
  return mediaFileUriCache.get(key);
}

export async function resolveOriginalBlob(key: string): Promise<Blob | null> {
  if (!key) return null;
  const mem = originalFileCache.get(key);
  if (mem) return mem;

  try {
    const db = await getMediaDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const res = req.result;
        if (res instanceof Blob) {
          originalFileCache.set(key, res);
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function uploadMediaToGemini(
  blob: Blob,
  fileName: string,
  mimeType: string
): Promise<{ fileUri: string; mimeType: string }> {
  const CHUNK_SIZE = 6 * 1024 * 1024; // 6 MB binary chunks stay safely below Cloud Run 32MB limit
  const totalChunks = Math.max(1, Math.ceil(blob.size / CHUNK_SIZE));
  const uploadId = `upl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(blob.size, start + CHUNK_SIZE);
    const slice = blob.slice(start, end);

    let chunkOk = false;
    let lastErr = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
        const res = await authFetch(
          `/api/upload-media/chunk?uploadId=${encodeURIComponent(uploadId)}&chunkIndex=${i}&totalChunks=${totalChunks}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: slice,
          }
        );
        if (res.ok) {
          chunkOk = true;
          break;
        }
        const errData = await res.json().catch(() => ({}));
        lastErr = errData?.error || `HTTP ${res.status}`;
      } catch (err: any) {
        lastErr = err?.message || 'Network error';
      }
    }
    if (!chunkOk) {
      throw new Error(`Gagal mengunggah bagian video (${i + 1}/${totalChunks}): ${lastErr}`);
    }
  }

  const finRes = await authFetch('/api/upload-media/finalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uploadId,
      totalChunks,
      fileName,
      mimeType,
    }),
  });

  if (!finRes.ok) {
    const errData = await finRes.json().catch(() => ({}));
    throw new Error(errData?.error || `Gagal memproses video di server Gemini (HTTP ${finRes.status}).`);
  }

  const data = await finRes.json();
  if (!data?.fileUri) {
    throw new Error('Server tidak mengembalikan referensi fileUri Gemini.');
  }
  return { fileUri: data.fileUri, mimeType: data.mimeType || mimeType };
}

export async function resolveMediaBase64(key: string): Promise<string | undefined> {
  if (!key) return undefined;
  const memoryCached = base64MediaCache.get(key);
  if (memoryCached) return memoryCached;

  try {
    const db = await getMediaDB();
    if (!db) return undefined;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = async () => {
        const result = req.result;
        if (!result) {
          resolve(undefined);
        } else if (result instanceof Blob || result instanceof File) {
          try {
            const dataUrl = await readFileAsDataUrl(result as File);
            const b64 = extractBase64(dataUrl);
            storeMediaBase64(key, b64);
            resolve(b64);
          } catch {
            resolve(undefined);
          }
        } else if (typeof result === 'string') {
          const b64 = extractBase64(result);
          storeMediaBase64(key, b64);
          resolve(b64);
        } else {
          resolve(undefined);
        }
      };
      req.onerror = () => resolve(undefined);
    });
  } catch {
    return undefined;
  }
}

// Persistent IndexedDB store for 100% uncompressed raw Blobs/Files
const DB_NAME = 'maria_highres_media_db';
const STORE_NAME = 'original_media';

function getMediaDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function storeOriginalMediaBlob(key: string, data: Blob | File | string): Promise<void> {
  try {
    const db = await getMediaDB();
    if (!db) return;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(data, key);
  } catch (err) {
    console.warn('Could not store full media in IndexedDB:', err);
  }
}

export async function getOriginalMediaBlob(key: string): Promise<string | null> {
  // 1. Check memory cache first
  const cached = originalMediaCache.get(key);
  if (cached) return cached;

  // 2. Check IndexedDB
  try {
    const db = await getMediaDB();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const result = req.result;
        if (!result) {
          resolve(null);
        } else if (result instanceof Blob) {
          const blobUrl = URL.createObjectURL(result);
          originalMediaCache.set(key, blobUrl);
          resolve(blobUrl);
        } else if (typeof result === 'string') {
          originalMediaCache.set(key, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export interface StoredMediaEntry {
  id: string;
  keys: string[];
  name: string;
  mediaType: 'image' | 'video' | 'document';
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
  isObjectUrl: boolean;
  source: 'upload' | 'library' | 'archive';
  lastModified?: number;
}

function inferDocumentMimeFromName(name: string): string {
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.txt') || lower.endsWith('.log')) return 'text/plain';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.rtf')) return 'application/rtf';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  if (lower.endsWith('.xml')) return 'application/xml';
  return 'application/octet-stream';
}

function inferMediaKindFromKeyOrMime(key: string, mime: string): 'image' | 'video' | 'document' | null {
  const lowerMime = (mime || '').toLowerCase();
  if (lowerMime.startsWith('image/')) return 'image';
  if (lowerMime.startsWith('video/')) return 'video';
  if (lowerMime.startsWith('audio/')) return null;

  const lowerKey = (key || '').toLowerCase();
  if (/\.(png|jpe?g|webp|gif|bmp|svg|heic|avif)(\?|$)/i.test(lowerKey) || lowerKey.startsWith('lib_media_') || lowerKey.startsWith('lib_arch_img_')) {
    return 'image';
  }
  if (/\.(mp4|webm|mov|avi|mkv|3gp|m4v)(\?|$)/i.test(lowerKey) || lowerKey.startsWith('vid-')) {
    return 'video';
  }
  if (/\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?|$)/i.test(lowerKey) || lowerKey.startsWith('voice_')) {
    return null;
  }

  if (
    lowerMime === 'application/pdf' ||
    lowerMime.includes('word') ||
    lowerMime.includes('document') ||
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    lowerMime.includes('presentation') ||
    lowerMime.includes('powerpoint') ||
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/rtf' ||
    lowerMime === 'application/zip' ||
    lowerMime === 'application/x-zip-compressed' ||
    lowerMime === 'application/xml'
  ) {
    return 'document';
  }

  if (
    /\.(pdf|docx?|xlsx?|pptx?|txt|md|markdown|csv|json|rtf|odt|ods|odp|zip|rar|7z|html?|xml|ya?ml|py|tsx?|jsx?|css|sql|log)(\?|$)/i.test(lowerKey) ||
    lowerKey.startsWith('doc_')
  ) {
    return 'document';
  }

  return null;
}

export async function listStoredMediaUploads(): Promise<StoredMediaEntry[]> {
  try {
    const db = await getMediaDB();
    if (!db) return [];
    return await new Promise((resolve) => {
      const entriesBySig = new Map<string, StoredMediaEntry>();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          const list = Array.from(entriesBySig.values()).sort((a, b) => {
            const timeDiff = (b.lastModified || 0) - (a.lastModified || 0);
            if (timeDiff !== 0) return timeDiff;
            return b.sizeBytes - a.sizeBytes;
          });
          resolve(list);
          return;
        }

        const keyStr = String(cursor.key || '');
        const val = cursor.value;

        let mediaType: 'image' | 'video' | 'document' | null = null;
        let mimeType = '';
        let sizeBytes = 0;
        let previewUrl = '';
        let isObjectUrl = false;
        let name = keyStr;
        let lastModified: number | undefined;

        if (val instanceof Blob) {
          mimeType = val.type || '';
          const fileName = val instanceof File && val.name ? val.name : keyStr;
          mediaType = inferMediaKindFromKeyOrMime(fileName, mimeType);
          // Any non-image/video/audio File uploaded by the user is a document/file
          if (!mediaType && val instanceof File && !mimeType.toLowerCase().startsWith('audio/')) {
            mediaType = 'document';
          }
          if (mediaType) {
            sizeBytes = val.size;
            name = fileName;
            lastModified = val instanceof File && val.lastModified ? val.lastModified : undefined;
            previewUrl = URL.createObjectURL(val);
            isObjectUrl = true;
            if (!mimeType || mimeType === 'application/octet-stream') {
              mimeType =
                mediaType === 'video'
                  ? 'video/mp4'
                  : mediaType === 'image'
                  ? 'image/jpeg'
                  : inferDocumentMimeFromName(fileName);
            }
          }
        } else if (typeof val === 'string') {
          if (val.startsWith('data:image/')) {
            mediaType = 'image';
            mimeType = val.slice(5, val.indexOf(';') > 5 ? val.indexOf(';') : 15) || 'image/jpeg';
          } else if (val.startsWith('data:video/')) {
            mediaType = 'video';
            mimeType = val.slice(5, val.indexOf(';') > 5 ? val.indexOf(';') : 15) || 'video/mp4';
          } else if (
            val.startsWith('data:application/') ||
            val.startsWith('data:text/')
          ) {
            mediaType = 'document';
            const semiIdx = val.indexOf(';');
            mimeType = semiIdx > 5 ? val.slice(5, semiIdx) : inferDocumentMimeFromName(keyStr);
          }
          if (mediaType) {
            sizeBytes = Math.round((val.length * 3) / 4);
            previewUrl = val;
            isObjectUrl = false;
          }
        }

        if (mediaType) {
          const source: StoredMediaEntry['source'] = keyStr.startsWith('lib_media_')
            ? 'library'
            : keyStr.startsWith('lib_arch_')
            ? 'archive'
            : 'upload';

          // Group twin keys (e.g., `att_123` + `document.pdf` pointing to the same uploaded File)
          const sig =
            val instanceof File
              ? `file::${val.name}::${val.size}::${val.lastModified}::${mimeType}`
              : `key::${keyStr}`;

          const existing = entriesBySig.get(sig);
          if (existing) {
            if (!existing.keys.includes(keyStr)) existing.keys.push(keyStr);
            if (isObjectUrl && previewUrl) URL.revokeObjectURL(previewUrl);
            if (existing.source === 'upload' && source !== 'upload') {
              existing.source = source;
            }
          } else {
            entriesBySig.set(sig, {
              id: keyStr,
              keys: [keyStr],
              name,
              mediaType,
              mimeType,
              sizeBytes,
              previewUrl,
              isObjectUrl,
              source,
              lastModified,
            });
          }
        }

        cursor.continue();
      };

      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteStoredMediaKeys(keys: string[]): Promise<void> {
  if (!keys || keys.length === 0) return;
  for (const k of keys) {
    const cachedUrl = originalMediaCache.get(k);
    if (cachedUrl && cachedUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(cachedUrl);
      } catch {}
    }
    originalMediaCache.delete(k);
    base64MediaCache.delete(k);
    originalFileCache.delete(k);
    mediaFileUriCache.delete(k);
  }
  try {
    const db = await getMediaDB();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const k of keys) {
        try {
          store.delete(k);
        } catch {}
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

export async function clearStoredMediaUploads(
  filter: 'all' | 'image' | 'video' | 'document' = 'all'
): Promise<number> {
  const entries = await listStoredMediaUploads();
  const targets =
    filter === 'all' ? entries : entries.filter((e) => e.mediaType === filter);
  const allKeys: string[] = [];
  for (const entry of targets) {
    if (entry.isObjectUrl && entry.previewUrl) {
      try {
        URL.revokeObjectURL(entry.previewUrl);
      } catch {}
    }
    allKeys.push(...entry.keys);
  }
  await deleteStoredMediaKeys(allKeys);
  return targets.length;
}

// Generate crystal-sharp high-fidelity thumbnail for image preview (up to 480px with clean quality, safe for Firestore)
export function generateImageThumbnail(file: File, maxDimension: number = 480, quality: number = 0.72): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          // Only downscale if the image exceeds maxDimension (e.g. 1600px)
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, width, height);

            const thumbUrl = canvas.toDataURL('image/jpeg', quality);
            resolve(thumbUrl);
            return;
          }
        } catch {
          // Fallback to raw data url
        }
        resolve(reader.result as string);
      };
      img.onerror = () => resolve(reader.result as string);
      img.src = reader.result as string;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

// Generate thumbnail for video preview from the first video frame
export function generateVideoThumbnail(file: File): Promise<string> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    video.muted = true;
    video.playsInline = true;
    video.currentTime = 0.5;

    let resolved = false;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.remove();
    };

    video.onloadeddata = () => {
      video.currentTime = 0.5;
    };

    video.onseeked = () => {
      if (resolved) return;
      resolved = true;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(video.videoWidth || 640, 720);
        canvas.height = (canvas.width * (video.videoHeight || 360)) / (video.videoWidth || 640);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const thumbUrl = canvas.toDataURL('image/jpeg', 0.85);
          cleanup();
          resolve(thumbUrl);
          return;
        }
      } catch {
        // Fallback
      }
      cleanup();
      resolve('');
    };

    video.onerror = () => {
      if (!resolved) {
        resolved = true;
        cleanup();
        resolve('');
      }
    };

    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        cleanup();
        resolve('');
      }
    }, 2000);
  });
}
