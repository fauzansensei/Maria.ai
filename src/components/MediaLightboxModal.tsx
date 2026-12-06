import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  CircleArrowDown,
  Loader2,
  Pause,
  Play,
  Share2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  downloadMediaFullSize,
  shareMediaWithFallback,
} from '../lib/mediaShareUtils.ts';
import { MediaShareSheet, MediaShareSheetState } from './MediaShareSheet.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';

export interface LightboxMedia {
  url: string;
  type: 'image' | 'video';
  name?: string;
  size?: number;
  isGif?: boolean;
}

interface MediaLightboxModalProps {
  media: LightboxMedia | null;
  onClose: () => void;
}

export const MediaLightboxModal: React.FC<MediaLightboxModalProps> = ({ media, onClose }) => {
  const { isEn } = useLanguage();
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dismissY, setDismissY] = useState<number>(0);

  // Full-screen overlay chrome visibility (tap anywhere to toggle like reference video)
  const [showChrome, setShowChrome] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isSharing, setIsSharing] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [shareSheetData, setShareSheetData] = useState<MediaShareSheetState | null>(null);

  // Video / sound-GIF playback state
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [videoTime, setVideoTime] = useState<number>(0);

  // Gesture refs
  const initialPinchDistRef = useRef<number | null>(null);
  const initialZoomRef = useRef<number>(1);
  const touchStartRef = useRef<{ x: number; y: number; time: number }>({ x: 0, y: 0, time: 0 });
  const lastTapRef = useRef<number>(0);
  const movedDuringGestureRef = useRef<boolean>(false);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const showToast = useCallback((msg: string, durationMs: number = 2600) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (durationMs > 0) {
      toastTimerRef.current = setTimeout(() => {
        setToastMessage(null);
      }, durationMs);
    }
  }, []);

  // Reset state whenever media opens/changes
  useEffect(() => {
    if (media) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setDismissY(0);
      setShowChrome(true);
      setIsSaving(false);
      setIsSharing(false);
      setShareSheetData(null);
      setToastMessage(null);
      setIsPlaying(true);
      setIsMuted(Boolean(media.isGif));
      setVideoDuration(0);
      setVideoTime(0);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'auto';
    }
    return () => {
      document.body.style.overflow = 'auto';
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [media]);

  // Esc key to close share sheet first, then lightbox
  useEffect(() => {
    if (!media) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (shareSheetData) {
          setShareSheetData(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [media, onClose, shareSheetData]);

  const scheduleChromeToggle = useCallback(() => {
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    singleTapTimerRef.current = setTimeout(() => {
      setShowChrome((prev) => !prev);
      singleTapTimerRef.current = null;
    }, 210);
  }, []);

  const toggleDoubleTapZoom = useCallback(() => {
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    if (media?.type !== 'image') return;
    if (zoom > 1.05) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setDismissY(0);
    } else {
      setZoom(2.5);
      setPan({ x: 0, y: 0 });
    }
  }, [media?.type, zoom]);

  // Touch handlers for pinch-to-zoom, swipe-to-dismiss, 1-finger pan, and tap-to-toggle chrome
  const handleTouchStart = (e: React.TouchEvent) => {
    movedDuringGestureRef.current = false;

    if (e.touches.length === 2 && media?.type === 'image') {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      initialPinchDistRef.current = dist;
      initialZoomRef.current = zoom;
      setIsDragging(false);
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const now = Date.now();
      const timeDiff = now - lastTapRef.current;
      lastTapRef.current = now;

      touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: now };

      if (media?.type === 'image' && timeDiff < 260 && timeDiff > 0) {
        e.preventDefault();
        toggleDoubleTapZoom();
        return;
      }

      if (zoom > 1.05) {
        setIsDragging(true);
        setDragStart({ x: touch.clientX - pan.x, y: touch.clientY - pan.y });
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && initialPinchDistRef.current !== null && media?.type === 'image') {
      e.preventDefault();
      movedDuringGestureRef.current = true;
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const scaleMultiplier = currentDist / initialPinchDistRef.current;
      const newZoom = Math.min(6.0, Math.max(1.0, +(initialZoomRef.current * scaleMultiplier).toFixed(2)));
      setZoom(newZoom);
      if (newZoom <= 1.05) {
        setPan({ x: 0, y: 0 });
      }
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const movedDist = Math.hypot(
        touch.clientX - touchStartRef.current.x,
        touch.clientY - touchStartRef.current.y
      );
      if (movedDist > 8) {
        movedDuringGestureRef.current = true;
      }

      if (zoom > 1.05 && isDragging) {
        e.preventDefault();
        setPan({
          x: touch.clientX - dragStart.x,
          y: touch.clientY - dragStart.y,
        });
        return;
      }

      if (zoom <= 1.05) {
        const deltaY = touch.clientY - touchStartRef.current.y;
        if (Math.abs(deltaY) > 10) {
          setDismissY(deltaY);
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      initialPinchDistRef.current = null;
    }
    if (e.touches.length === 0) {
      setIsDragging(false);

      if (zoom <= 1.05 && Math.abs(dismissY) > 95) {
        onClose();
        return;
      }
      setDismissY(0);

      if (zoom <= 1.05) {
        setPan({ x: 0, y: 0 });
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    movedDuringGestureRef.current = false;
    touchStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    if (zoom <= 1.05) return;
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const movedDist = Math.hypot(
      e.clientX - touchStartRef.current.x,
      e.clientY - touchStartRef.current.y
    );
    if (movedDist > 6) {
      movedDuringGestureRef.current = true;
    }
    if (!isDragging || zoom <= 1.05) return;
    e.preventDefault();
    setPan({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (media?.type !== 'image') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY < 0) {
        setZoom((prev) => Math.min(6.0, +(prev + 0.25).toFixed(2)));
      } else {
        setZoom((prev) => {
          const next = Math.max(1.0, +(prev - 0.25).toFixed(2));
          if (next <= 1.05) setPan({ x: 0, y: 0 });
          return next;
        });
      }
    },
    [media]
  );

  const handleViewportClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (movedDuringGestureRef.current) return;
    if (media?.type === 'image') {
      scheduleChromeToggle();
    } else {
      setShowChrome((prev) => !prev);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleDoubleTapZoom();
  };

  const handleSave = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!media || isSaving) return;
    setIsSaving(true);
    try {
      await downloadMediaFullSize({
        url: media.url,
        type: media.type,
        name: media.name,
        isGif: media.isGif,
        isEn,
        onStatus: (msg) => showToast(msg, 2800),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!media || isSharing) return;
    setIsSharing(true);
    try {
      const result = await shareMediaWithFallback({
        url: media.url,
        type: media.type,
        name: media.name,
        isGif: media.isGif,
        isEn,
        onStatus: (msg) => showToast(msg, 0),
      });
      if (result.status === 'fallback') {
        setToastMessage(null);
        setShareSheetData({
          url: media.url,
          type: media.type,
          name: media.name,
          isGif: media.isGif,
          asset: result.asset,
          publicUrl: result.publicUrl,
        });
      } else {
        setToastMessage(null);
      }
    } finally {
      setIsSharing(false);
    }
  };

  const toggleVideoPlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = videoElRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleVideoMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = videoElRef.current;
    const next = !isMuted;
    setIsMuted(next);
    if (el) {
      el.muted = next;
    }
  };

  if (!media) return null;

  const bgOpacity = Math.max(0.25, 1 - Math.abs(dismissY) / 320);

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#090a0e] select-none overflow-hidden animate-in fade-in duration-150"
      style={{ opacity: bgOpacity }}
      onWheel={handleWheel}
      onMouseUp={handleMouseUp}
    >
      {/* Ambient Blurred Media Backdrop (matching Gemini full-screen lightbox) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {media.type === 'video' ? (
          <video
            src={media.url}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            className="w-full h-full object-cover scale-125 blur-3xl opacity-55 brightness-50"
          />
        ) : (
          <img
            src={media.url}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-125 blur-3xl opacity-55 brightness-50"
          />
        )}
        <div className="absolute inset-0 bg-black/35" />
      </div>

      {/* Top-Left Minimal Floating Circular Close Button */}
      <div
        className={`fixed top-4 left-4 z-30 transition-all duration-200 ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label={isEn ? 'Close preview' : 'Tutup pratinjau'}
          title={isEn ? 'Close' : 'Tutup'}
          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md border border-white/15 text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer active:scale-95"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Edge-to-Edge Media Viewport (Single-Tap Toggles Overlay Chrome) */}
      <div
        className="relative z-10 w-full h-full flex items-center justify-center overflow-hidden touch-none"
        onClick={handleViewportClick}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {media.type === 'video' ? (
          <div
            className="w-full h-full flex items-center justify-center transition-transform duration-100 ease-out"
            style={{
              transform: `translate3d(0px, ${dismissY}px, 0px)`,
            }}
          >
            <video
              ref={videoElRef}
              src={media.url}
              autoPlay
              loop
              muted={isMuted}
              playsInline
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime || 0)}
              className="w-full h-full max-w-full max-h-full object-contain shadow-2xl"
            />
          </div>
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center transition-transform ${
              isDragging ? 'cursor-grabbing duration-0' : 'duration-100 ease-out'
            } ${zoom > 1.05 ? 'cursor-grab' : 'cursor-pointer'}`}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y + dismissY}px, 0px) scale3d(${zoom}, ${zoom}, 1)`,
              transformOrigin: 'center center',
            }}
            onDoubleClick={handleDoubleClick}
          >
            <img
              src={media.url}
              alt={media.name || (media.isGif ? 'GIF' : 'Pratinjau media')}
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-full h-full max-w-full max-h-full object-contain select-none"
            />
          </div>
        )}
      </div>

      {/* Slim Video Scrubber above bottom pill (for non-GIF videos when chrome is visible) */}
      {media.type === 'video' && !media.isGif && videoDuration > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-30 w-[min(90vw,360px)] px-4 py-2 rounded-full bg-black/55 backdrop-blur-md border border-white/10 flex items-center gap-3 transition-all duration-200 ${
            showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'
          }`}
        >
          <span className="text-[11px] font-mono tabular-nums text-white/80 shrink-0">
            {Math.floor(videoTime / 60)}:{String(Math.floor(videoTime % 60)).padStart(2, '0')}
          </span>
          <input
            type="range"
            min={0}
            max={videoDuration}
            step={0.05}
            value={Math.min(videoTime, videoDuration)}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVideoTime(next);
              if (videoElRef.current) videoElRef.current.currentTime = next;
            }}
            aria-label={isEn ? 'Seek video' : 'Geser posisi video'}
            className="flex-1 accent-white h-1 cursor-pointer"
          />
          <span className="text-[11px] font-mono tabular-nums text-white/60 shrink-0">
            {Math.floor(videoDuration / 60)}:{String(Math.floor(videoDuration % 60)).padStart(2, '0')}
          </span>
        </div>
      )}

      {/* Bottom Floating Frosted Action Pill (Share, Save, plus Sound/Play for Video & GIF) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`fixed bottom-7 left-1/2 -translate-x-1/2 z-30 transition-all duration-200 ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <div className="rounded-full bg-[#1b1c20]/85 backdrop-blur-xl border border-white/10 shadow-2xl px-5 py-2 flex items-center gap-5 sm:gap-7">
          {media.type === 'video' && !media.isGif && (
            <button
              type="button"
              onClick={toggleVideoPlay}
              className="flex flex-col items-center justify-center gap-1 min-w-[48px] min-h-[44px] text-white/90 hover:text-white transition-colors cursor-pointer active:scale-95"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                {isPlaying ? (isEn ? 'Pause' : 'Jeda') : isEn ? 'Play' : 'Putar'}
              </span>
            </button>
          )}

          {media.type === 'video' && (
            <button
              type="button"
              onClick={toggleVideoMute}
              className="flex flex-col items-center justify-center gap-1 min-w-[48px] min-h-[44px] text-white/90 hover:text-white transition-colors cursor-pointer active:scale-95"
            >
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5 text-blue-300" />}
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                {isMuted ? (isEn ? 'Sound' : 'Suara') : isEn ? 'Mute' : 'Bisukan'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleShare}
            disabled={isSharing}
            className="flex flex-col items-center justify-center gap-1 min-w-[48px] min-h-[44px] text-white/90 hover:text-white transition-colors cursor-pointer active:scale-95 disabled:opacity-60"
          >
            {isSharing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Share2 className="w-5 h-5" />
            )}
            <span className="text-[11px] font-medium leading-none whitespace-nowrap">
              {isEn ? 'Share' : 'Bagikan'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="flex flex-col items-center justify-center gap-1 min-w-[48px] min-h-[44px] text-white/90 hover:text-white transition-colors cursor-pointer active:scale-95 disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <CircleArrowDown className="w-5 h-5" />
            )}
            <span className="text-[11px] font-medium leading-none whitespace-nowrap">
              {isEn ? 'Save' : 'Simpan'}
            </span>
          </button>
        </div>
      </div>

      {/* Transient Status Toast (Downloading full size / Preparing share / Downloaded) */}
      {toastMessage && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[10001] w-[min(92vw,380px)] px-4 py-3 rounded-2xl bg-[#202229] border border-white/10 text-white text-xs sm:text-sm font-medium shadow-2xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* Fallback Share Bottom Sheet (when native Web Share files isn't supported) */}
      <MediaShareSheet
        shareData={shareSheetData}
        onClose={() => setShareSheetData(null)}
        onToast={(msg) => showToast(msg, 2400)}
      />
    </div>
  );
};
