export interface ResolvedMediaAsset {
  blob: Blob;
  filename: string;
  mimeType: string;
  file: File;
}

export interface MediaShareOptions {
  url: string;
  type: 'image' | 'video';
  name?: string;
  isGif?: boolean;
  isEn?: boolean;
  onStatus?: (message: string) => void;
}

export interface MediaShareResult {
  status: 'shared' | 'cancelled' | 'fallback';
  asset?: ResolvedMediaAsset;
  publicUrl?: string;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/gif': 'gif',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

function inferMimeFromUrl(url: string, mediaType: 'image' | 'video', isGif?: boolean): string {
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;,]+)/i);
    if (match?.[1]) return match[1].toLowerCase();
  }
  const cleanUrl = url.split('?')[0].toLowerCase();
  if (cleanUrl.endsWith('.gif')) return 'image/gif';
  if (cleanUrl.endsWith('.webp')) return 'image/webp';
  if (cleanUrl.endsWith('.png')) return 'image/png';
  if (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanUrl.endsWith('.webm')) return 'video/webm';
  if (cleanUrl.endsWith('.mov')) return 'video/quicktime';
  if (cleanUrl.endsWith('.mp4') || cleanUrl.endsWith('.gifv')) return 'video/mp4';

  if (isGif) {
    return mediaType === 'video' ? 'video/mp4' : 'image/gif';
  }
  return mediaType === 'video' ? 'video/mp4' : 'image/png';
}

export function normalizeMediaFilename(
  rawName: string | undefined,
  mimeType: string,
  mediaType: 'image' | 'video',
  isGif?: boolean
): string {
  const ext = MIME_TO_EXT[mimeType] || (isGif ? (mediaType === 'video' ? 'mp4' : 'gif') : mediaType === 'video' ? 'mp4' : 'png');
  const trimmed = (rawName || '').trim();
  if (!trimmed) {
    if (isGif) return mediaType === 'video' ? `Maria_GIF_${Date.now()}.mp4` : `Maria_GIF_${Date.now()}.gif`;
    return mediaType === 'video' ? `Maria_Video_${Date.now()}.mp4` : `Maria_Image_${Date.now()}.png`;
  }
  const safeBase = trimmed.replace(/[\\/:*?"<>|]+/g, '_');
  if (/\.[a-z0-9]{2,5}$/i.test(safeBase)) {
    return safeBase;
  }
  return `${safeBase}.${ext}`;
}

export async function resolveMediaAsset(
  url: string,
  name?: string,
  mediaType: 'image' | 'video' = 'image',
  isGif?: boolean
): Promise<ResolvedMediaAsset> {
  let blob: Blob;

  if (url.startsWith('data:')) {
    const [header, dataPart = ''] = url.split(',');
    const mimeMatch = header.match(/^data:([^;,]+)/i);
    const mime = mimeMatch?.[1] || inferMimeFromUrl(url, mediaType, isGif);
    const isBase64 = /;base64/i.test(header);
    if (isBase64) {
      const binary = atob(dataPart);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: mime });
    } else {
      blob = new Blob([decodeURIComponent(dataPart)], { type: mime });
    }
  } else {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    blob = await res.blob();
  }

  const mimeType =
    blob.type && blob.type !== 'application/octet-stream'
      ? blob.type.toLowerCase()
      : inferMimeFromUrl(url, mediaType, isGif);
  const typedBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
  const filename = normalizeMediaFilename(name, mimeType, mediaType, isGif);
  const file = new File([typedBlob], filename, { type: mimeType });

  return { blob: typedBlob, filename, mimeType, file };
}

export async function downloadMediaFullSize(options: MediaShareOptions): Promise<{ ok: boolean; filename?: string }> {
  const { url, type, name, isGif, isEn, onStatus } = options;
  onStatus?.(isEn ? 'Downloading full size...' : 'Mengunduh ukuran penuh...');

  try {
    const asset = await resolveMediaAsset(url, name, type, isGif);
    const objUrl = URL.createObjectURL(asset.blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = asset.filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);

    onStatus?.(
      type === 'video'
        ? isEn
          ? 'Video downloaded'
          : 'Video diunduh'
        : isGif
        ? isEn
          ? 'GIF downloaded'
          : 'GIF diunduh'
        : isEn
        ? 'Image downloaded'
        : 'Gambar diunduh'
    );
    return { ok: true, filename: asset.filename };
  } catch {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = normalizeMediaFilename(name, inferMimeFromUrl(url, type, isGif), type, isGif);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onStatus?.(isEn ? 'Download started' : 'Unduhan dimulai');
      return { ok: true };
    } catch {
      onStatus?.(isEn ? 'Could not download media' : 'Gagal mengunduh media');
      return { ok: false };
    }
  }
}

export async function shareMediaWithFallback(options: MediaShareOptions): Promise<MediaShareResult> {
  const { url, type, name, isGif, isEn, onStatus } = options;
  const isHttpPublic = /^https?:\/\//i.test(url);

  onStatus?.(isEn ? 'Preparing media to share...' : 'Menyiapkan media untuk dibagikan...');

  let asset: ResolvedMediaAsset | undefined;
  try {
    asset = await resolveMediaAsset(url, name, type, isGif);
  } catch {
    asset = undefined;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    if (asset && typeof navigator.canShare === 'function') {
      try {
        if (navigator.canShare({ files: [asset.file] })) {
          await navigator.share({
            files: [asset.file],
            title: asset.filename,
          });
          return { status: 'shared', asset, publicUrl: isHttpPublic ? url : undefined };
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { status: 'cancelled', asset, publicUrl: isHttpPublic ? url : undefined };
        }
      }
    }

    if (isHttpPublic) {
      try {
        await navigator.share({
          title: name || 'Maria AI Media',
          url,
        });
        return { status: 'shared', asset, publicUrl: url };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { status: 'cancelled', asset, publicUrl: url };
        }
      }
    }
  }

  return {
    status: 'fallback',
    asset,
    publicUrl: isHttpPublic ? url : undefined,
  };
}

export async function copyMediaImageToClipboard(asset?: ResolvedMediaAsset, fallbackUrl?: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
  try {
    const ClipboardItemCtor = (window as any).ClipboardItem;
    if (ClipboardItemCtor && typeof navigator.clipboard.write === 'function' && asset?.mimeType.startsWith('image/')) {
      let pngBlob = asset.blob;
      if (asset.mimeType !== 'image/png') {
        const imgUrl = URL.createObjectURL(asset.blob);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = imgUrl;
          });
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width || 512;
          canvas.height = img.naturalHeight || img.height || 512;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            const converted = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
            if (converted) pngBlob = converted;
          }
        } finally {
          URL.revokeObjectURL(imgUrl);
        }
      }
      await navigator.clipboard.write([new ClipboardItemCtor({ 'image/png': pngBlob })]);
      return true;
    }
  } catch {}

  if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl)) {
    try {
      await navigator.clipboard.writeText(fallbackUrl);
      return true;
    } catch {}
  }
  return false;
}
