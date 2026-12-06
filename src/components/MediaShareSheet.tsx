import React, { useState } from 'react';
import { Check, Copy, Download, Link2, Share2, X } from 'lucide-react';
import {
  copyMediaImageToClipboard,
  downloadMediaFullSize,
  ResolvedMediaAsset,
} from '../lib/mediaShareUtils.ts';
import { formatBytes } from '../lib/mediaUtils.ts';
import { useLanguage } from '../context/LanguageContext.tsx';

export interface MediaShareSheetState {
  url: string;
  type: 'image' | 'video';
  name?: string;
  isGif?: boolean;
  asset?: ResolvedMediaAsset;
  publicUrl?: string;
}

interface MediaShareSheetProps {
  shareData: MediaShareSheetState | null;
  onClose: () => void;
  onToast?: (message: string) => void;
}

export const MediaShareSheet: React.FC<MediaShareSheetProps> = ({
  shareData,
  onClose,
  onToast,
}) => {
  const { isEn } = useLanguage();
  const [copiedAction, setCopiedAction] = useState<'image' | 'link' | null>(null);

  if (!shareData) return null;

  const titleLabel = shareData.isGif
    ? isEn
      ? 'Share GIF'
      : 'Berbagi GIF'
    : shareData.type === 'video'
    ? isEn
      ? 'Share Video'
      : 'Berbagi Video'
    : isEn
    ? 'Share Image'
    : 'Berbagi Gambar';

  const displayFilename =
    shareData.asset?.filename ||
    shareData.name ||
    (shareData.isGif ? 'animation.gif' : shareData.type === 'video' ? 'video.mp4' : 'image.png');

  const handleCopyImage = async () => {
    const ok = await copyMediaImageToClipboard(shareData.asset, shareData.publicUrl);
    if (ok) {
      setCopiedAction('image');
      onToast?.(isEn ? 'Copied to clipboard' : 'Disalin ke clipboard');
      setTimeout(() => setCopiedAction(null), 2000);
    } else {
      onToast?.(isEn ? 'Use Download to share this file' : 'Gunakan Unduh untuk membagikan file ini');
    }
  };

  const handleCopyLink = async () => {
    if (!shareData.publicUrl) return;
    try {
      await navigator.clipboard.writeText(shareData.publicUrl);
      setCopiedAction('link');
      onToast?.(isEn ? 'Link copied' : 'Tautan disalin');
      setTimeout(() => setCopiedAction(null), 2000);
    } catch {}
  };

  const handleDownloadAndClose = async () => {
    await downloadMediaFullSize({
      url: shareData.url,
      type: shareData.type,
      name: shareData.name,
      isGif: shareData.isGif,
      isEn,
      onStatus: onToast,
    });
    onClose();
  };

  const handleNativeShareFallback = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        if (shareData.asset && navigator.canShare?.({ files: [shareData.asset.file] })) {
          await navigator.share({
            files: [shareData.asset.file],
            title: displayFilename,
          });
          onClose();
          return;
        }
        if (shareData.publicUrl) {
          await navigator.share({
            title: displayFilename,
            url: shareData.publicUrl,
          });
          onClose();
          return;
        }
      } catch {}
    }
    await handleDownloadAndClose();
  };

  const encodedShareTarget = encodeURIComponent(shareData.publicUrl || displayFilename);

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#1b1c20] border border-white/10 text-white shadow-2xl p-5 pb-7 sm:pb-5 space-y-4 animate-in slide-in-from-bottom-4 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold tracking-tight text-white">{titleLabel}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Tutup'}
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preview Strip matching dark share sheet */}
        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/5 border border-white/10">
          <div className="w-14 h-14 rounded-xl overflow-hidden bg-black/50 shrink-0 flex items-center justify-center border border-white/10">
            {shareData.type === 'video' ? (
              <video
                src={shareData.url}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={shareData.url}
                alt={displayFilename}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate">{displayFilename}</div>
            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
              <span>
                {shareData.isGif ? 'GIF' : shareData.type === 'video' ? 'Video' : isEn ? 'Image' : 'Gambar'}
              </span>
              {shareData.asset?.blob.size ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(shareData.asset.blob.size)}</span>
                </>
              ) : null}
            </div>
            {shareData.publicUrl && (
              <div className="text-[11px] text-blue-400 truncate mt-0.5">{shareData.publicUrl}</div>
            )}
          </div>
        </div>

        {/* Action Targets */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadAndClose}
            className="flex flex-col items-center justify-center gap-1.5 min-h-[68px] p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
          >
            <Download className="w-5 h-5 text-blue-400" />
            <span className="text-[11px] font-medium text-slate-200 whitespace-nowrap">
              {isEn ? 'Save File' : 'Simpan File'}
            </span>
          </button>

          {shareData.type === 'image' && (
            <button
              type="button"
              onClick={handleCopyImage}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[68px] p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              {copiedAction === 'image' ? (
                <Check className="w-5 h-5 text-emerald-400" />
              ) : (
                <Copy className="w-5 h-5 text-slate-200" />
              )}
              <span className="text-[11px] font-medium text-slate-200 whitespace-nowrap">
                {copiedAction === 'image'
                  ? isEn
                    ? 'Copied'
                    : 'Disalin'
                  : isEn
                  ? 'Copy Image'
                  : 'Salin Gambar'}
              </span>
            </button>
          )}

          {shareData.publicUrl ? (
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[68px] p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              {copiedAction === 'link' ? (
                <Check className="w-5 h-5 text-emerald-400" />
              ) : (
                <Link2 className="w-5 h-5 text-slate-200" />
              )}
              <span className="text-[11px] font-medium text-slate-200 whitespace-nowrap">
                {copiedAction === 'link'
                  ? isEn
                    ? 'Link Copied'
                    : 'Tautan Disalin'
                  : isEn
                  ? 'Copy Link'
                  : 'Salin Tautan'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNativeShareFallback}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[68px] p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              <Share2 className="w-5 h-5 text-emerald-400" />
              <span className="text-[11px] font-medium text-slate-200 whitespace-nowrap">
                {isEn ? 'Share App' : 'Kirim File'}
              </span>
            </button>
          )}
        </div>

        {shareData.publicUrl && (
          <div className="flex items-center gap-2 pt-1">
            <a
              href={`https://wa.me/?text=${encodedShareTarget}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-10 rounded-xl bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/30 text-[#4ade80] text-xs font-semibold flex items-center justify-center transition-colors no-underline"
            >
              WhatsApp
            </a>
            <a
              href={`https://t.me/share/url?url=${encodedShareTarget}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-10 rounded-xl bg-[#229ED9]/15 hover:bg-[#229ED9]/25 border border-[#229ED9]/30 text-[#38bdf8] text-xs font-semibold flex items-center justify-center transition-colors no-underline"
            >
              Telegram
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
