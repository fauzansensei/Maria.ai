import React from 'react';
import {
  X,
  Image as ImageIcon,
  Camera,
  Mic,
  Folder,
  Palette,
  Compass,
  Globe,
  MapPin,
  AudioLines,
  Code2,
  ChevronRight,
  Lock,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.tsx';
import { MariaLogo } from './MariaLogo.tsx';

export interface ActionBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  // Circular quick actions
  onSelectPhotosVideos: () => void;
  onSelectCamera: () => void;
  onSelectGif: () => void;
  onSelectVoice: () => void;
  onSelectFiles: () => void;
  // Feature list actions
  onOpenImageStudio: () => void;
  onOpenMusicVoice: () => void;
  onOpenCanvasCode: () => void;
  onOpenBrowser?: () => void;
  onOpenMaps?: () => void;
  // Toggles
  deepResearchActive: boolean;
  onToggleDeepResearch: () => void;
  webSearchActive: boolean;
  onToggleWebSearch: () => void;
  isPlus?: boolean;
  onOpenPlusModal?: () => void;
}

export const ActionBottomSheet: React.FC<ActionBottomSheetProps> = ({
  isOpen,
  onClose,
  onSelectPhotosVideos,
  onSelectCamera,
  onSelectGif,
  onSelectVoice,
  onSelectFiles,
  onOpenImageStudio,
  onOpenMusicVoice,
  onOpenCanvasCode,
  onOpenBrowser,
  onOpenMaps,
  deepResearchActive,
  onToggleDeepResearch,
  webSearchActive,
  onToggleWebSearch,
  isPlus = false,
  onOpenPlusModal,
}) => {
  const { isEn } = useLanguage();
  if (!isOpen) return null;

  const GifBadgeIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="3.2" />
      <path d="M9.6 9.8A2 2 0 0 0 6.3 11.3v1.4a2 2 0 0 0 3.5 1.3v-1.3H8.3" />
      <path d="M12.2 9.4v5.2" />
      <path d="M14.8 14.6V9.4h2.9" />
      <path d="M14.8 12h2.2" />
    </svg>
  );

  const quickActions = [
    {
      id: 'photos',
      label: isEn ? 'Photos & Videos' : 'Foto & Video',
      icon: ImageIcon,
      onClick: () => {
        onClose();
        onSelectPhotosVideos();
      },
    },
    {
      id: 'camera',
      label: isEn ? 'Camera' : 'Kamera',
      icon: Camera,
      onClick: () => {
        onClose();
        onSelectCamera();
      },
    },
    {
      id: 'gif',
      label: 'GIF',
      icon: GifBadgeIcon,
      onClick: () => {
        onClose();
        onSelectGif();
      },
    },
    {
      id: 'voice',
      label: isEn ? 'Voice' : 'Suara',
      icon: Mic,
      onClick: () => {
        onClose();
        onSelectVoice();
      },
    },
    {
      id: 'files',
      label: isEn ? 'Files' : 'Berkas',
      icon: Folder,
      onClick: () => {
        onClose();
        onSelectFiles();
      },
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Actions and Attachments Menu' : 'Menu Aksi dan Lampiran'}
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center animate-in fade-in duration-100 select-none p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#121318] border-t sm:border border-slate-200 dark:border-[#24262f] rounded-t-[28px] sm:rounded-3xl p-5 pb-6 text-slate-900 dark:text-white shadow-2xl animate-in slide-in-from-bottom-4 duration-150 ease-out">
        {/* Top Drag Handle */}
        <div className="w-10 h-1 bg-slate-300 dark:bg-neutral-700 rounded-full mx-auto mb-3.5 sm:hidden" />

        {/* Header Bar with Maria Branding & Close Button */}
        <div className="relative flex items-center justify-between mb-5 px-1">
          <div className="w-9" />

          <div className="flex items-center gap-2">
            <MariaLogo size="xs" />
            <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
              Maria <span className="text-[var(--maria-accent,#2563eb)]">AI</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close Menu' : 'Tutup Menu'}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#1e2028] dark:hover:bg-[#282a36] text-slate-600 hover:text-slate-900 dark:text-neutral-300 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* 5 Circular Quick Capture Actions */}
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2 px-0.5 mb-5">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center group cursor-pointer focus-visible:outline-none"
              >
                <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-slate-100 group-hover:bg-slate-200/80 dark:bg-[#1d1f26] dark:group-hover:bg-[#262832] border border-slate-200/80 dark:border-white/[0.06] flex items-center justify-center text-slate-700 group-hover:text-slate-950 dark:text-neutral-200 dark:group-hover:text-white transition-colors active:scale-95">
                  <Icon className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <span className="text-[11px] sm:text-[11.5px] text-slate-600 dark:text-neutral-300 font-medium mt-2 text-center leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Feature Action List Items */}
        <div className="space-y-1 pt-3 border-t border-slate-100 dark:border-[#1f212a]">
          {!isPlus && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                onClose();
                onOpenPlusModal?.();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClose();
                  onOpenPlusModal?.();
                }
              }}
              className="mb-2.5 p-3 rounded-2xl bg-slate-50 hover:bg-slate-100/80 dark:bg-[#191b22] dark:hover:bg-[#20222b] border border-slate-200/90 dark:border-white/[0.07] flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-white dark:bg-[#242632] border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0 text-[var(--maria-accent,#2563eb)]">
                  <Sparkles className="w-4 h-4" strokeWidth={1.85} />
                </div>
                <span className="text-xs font-medium text-slate-800 dark:text-neutral-200 truncate">
                  {isEn ? 'Unlock all smart features with Maria PLUS' : 'Buka Semua Fitur Cerdas dengan Maria PLUS'}
                </span>
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--maria-accent,#2563eb)] [background-image:var(--maria-accent-fill,none)] text-white text-[11px] font-semibold shrink-0 shadow-xs">
                Upgrade
              </span>
            </div>
          )}

          {/* 1. Images (Gambar AI) */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenImageStudio();
            }}
            className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left group cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <Palette className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate">
                  {isEn ? 'Images (AI Studio)' : 'Images (Gambar AI)'}
                  <span className="text-xs font-normal text-slate-500 dark:text-neutral-400">
                    {' · Free / 4K'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                  {isEn ? 'Create and edit HD images with Gemini 3.1' : 'Buat dan edit gambar HD dengan model Gemini 3.1'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500 group-hover:text-slate-700 dark:group-hover:text-neutral-200 shrink-0 ml-2" />
          </button>

          {/* 2. Deep Research */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (!isPlus) {
                onClose();
                onOpenPlusModal?.();
                return;
              }
              onToggleDeepResearch();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (!isPlus) {
                  onClose();
                  onOpenPlusModal?.();
                  return;
                }
                onToggleDeepResearch();
              }
            }}
            className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left cursor-pointer select-none"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  deepResearchActive
                    ? 'bg-[var(--maria-accent,#2563eb)] [background-image:var(--maria-accent-fill,none)] text-white'
                    : 'bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200'
                }`}
              >
                <Compass className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate flex items-center gap-1.5">
                  <span className="truncate">
                    {isEn ? 'Deep Research' : 'Deep Research (Pencarian Mendalam)'}
                  </span>
                  {!isPlus && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-neutral-400 shrink-0">
                      <span>·</span>
                      <Lock className="w-3 h-3" strokeWidth={2} />
                      <span>PLUS</span>
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                  {isEn ? 'Comprehensive research & analysis reports' : 'Laporan riset & analisis komprehensif'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={deepResearchActive}
              aria-label={isEn ? 'Toggle Deep Research' : 'Aktifkan Deep Research'}
              onClick={(e) => {
                e.stopPropagation();
                if (!isPlus) {
                  onClose();
                  onOpenPlusModal?.();
                  return;
                }
                onToggleDeepResearch();
              }}
              className={`w-11 h-6.5 rounded-full p-0.5 transition-colors duration-200 ease-in-out shrink-0 ml-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer ${
                deepResearchActive
                  ? 'bg-[var(--maria-accent,#2563eb)] [background-image:var(--maria-accent-fill,none)]'
                  : 'bg-slate-200 dark:bg-[#2a2d38]'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-white shadow-sm transform transition-transform duration-200 ease-in-out ${
                  deepResearchActive ? 'translate-x-4.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* 3. Web Search */}
          <div
            role="button"
            tabIndex={0}
            onClick={onToggleWebSearch}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggleWebSearch();
              }
            }}
            className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left cursor-pointer select-none"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  webSearchActive
                    ? 'bg-[var(--maria-accent,#2563eb)] [background-image:var(--maria-accent-fill,none)] text-white'
                    : 'bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200'
                }`}
              >
                <Globe className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate">
                  {isEn ? 'Web Search' : 'Web Search (Pencarian Web)'}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                  {isEn ? 'Access live news & Google Search results' : 'Akses berita & info live Google Search'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={webSearchActive}
              aria-label={isEn ? 'Toggle Web Search' : 'Aktifkan Web Search'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWebSearch();
              }}
              className={`w-11 h-6.5 rounded-full p-0.5 transition-colors duration-200 ease-in-out shrink-0 ml-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer ${
                webSearchActive
                  ? 'bg-[var(--maria-accent,#2563eb)] [background-image:var(--maria-accent-fill,none)]'
                  : 'bg-slate-200 dark:bg-[#2a2d38]'
              }`}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-white shadow-sm transform transition-transform duration-200 ease-in-out ${
                  webSearchActive ? 'translate-x-4.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* 3b. Built-in Maria Browser */}
          {onOpenBrowser && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBrowser();
              }}
              className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                  <Globe className="w-[18px] h-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate">
                    {isEn ? 'Maria Browser' : 'Browser Maria'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                    {isEn
                      ? 'Search the web & read pages directly inside Maria'
                      : 'Cari info & baca halaman web langsung di dalam Maria'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500 group-hover:text-slate-700 dark:group-hover:text-neutral-200 shrink-0 ml-2" />
            </button>
          )}

          {/* 3c. Interactive Google Maps */}
          {onOpenMaps && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMaps();
              }}
              className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                  <MapPin className="w-[18px] h-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate">
                    {isEn ? 'Google Maps' : 'Peta Google'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                    {isEn
                      ? 'Explore places & ask Maria with live map data'
                      : 'Jelajahi tempat & tanya Maria dengan data peta langsung'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500 group-hover:text-slate-700 dark:group-hover:text-neutral-200 shrink-0 ml-2" />
            </button>
          )}

          {/* 4. Music & Voice (Audio) */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenMusicVoice();
            }}
            className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left group cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <AudioLines className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate flex items-center gap-1.5">
                  <span className="truncate">Music &amp; Voice (Audio)</span>
                  {!isPlus && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-neutral-400 shrink-0">
                      <span>·</span>
                      <Lock className="w-3 h-3" strokeWidth={2} />
                      <span>PLUS</span>
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                  {isEn ? 'Create song lyrics, audio tracks, or voice memos' : 'Buat lirik lagu, trek audio, atau memo suara'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500 group-hover:text-slate-700 dark:group-hover:text-neutral-200 shrink-0 ml-2" />
          </button>

          {/* 5. Canvas & Code */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCanvasCode();
            }}
            className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors text-left group cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-[#1d1f26] text-slate-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <Code2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-neutral-100 truncate flex items-center gap-1.5">
                  <span className="truncate">Canvas &amp; Code</span>
                  {!isPlus && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-neutral-400 shrink-0">
                      <span>·</span>
                      <Lock className="w-3 h-3" strokeWidth={2} />
                      <span>PLUS</span>
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#9898a2] truncate mt-0.5">
                  {isEn ? 'Write code, documents, or build presentations' : 'Tulis kode, dokumen, atau buat presentasi'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500 group-hover:text-slate-700 dark:group-hover:text-neutral-200 shrink-0 ml-2" />
          </button>
        </div>
      </div>
    </div>
  );
};
