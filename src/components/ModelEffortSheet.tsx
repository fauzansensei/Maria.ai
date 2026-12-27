import React, { useState, useEffect } from 'react';
import { Check, ChevronRight, ChevronDown } from 'lucide-react';
import { AiMode, ThinkingEffort } from '../types/index.ts';
import { useLanguage } from '../context/LanguageContext.tsx';

export const THINKING_EFFORT_STORAGE_KEY = 'maria_thinking_effort';

export function readSavedThinkingEffort(): ThinkingEffort {
  if (typeof window === 'undefined') return 'medium';
  const raw = window.localStorage.getItem(THINKING_EFFORT_STORAGE_KEY);
  if (raw === 'low' || raw === 'high') return raw;
  return 'medium';
}

export function getModeShortLabel(mode: AiMode, isEn: boolean): string {
  switch (mode) {
    case 'thinking':
      return isEn ? 'Research' : 'Riset';
    case 'general':
      return 'Maria 4';
    case 'search':
      return isEn ? 'Web' : 'Maria Web';
    case 'fast':
      return isEn ? 'Fast' : 'Cepat';
    case 'science':
      return isEn ? 'Science' : 'Sains';
    case 'maps':
      return isEn ? 'Maps' : 'Peta';
    case 'image':
      return isEn ? 'Image' : 'Gambar';
    default:
      return 'Maria 4';
  }
}

export function getEffortLabel(effort: ThinkingEffort, isEn: boolean): string {
  if (effort === 'low') return isEn ? 'Low' : 'Rendah';
  if (effort === 'high') return isEn ? 'High' : 'Tinggi';
  return isEn ? 'Medium' : 'Sedang';
}

export interface ModelEffortSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeMode: AiMode;
  onSelectMode: (mode: AiMode) => void;
  effort: ThinkingEffort;
  onSelectEffort: (effort: ThinkingEffort) => void;
  onOpenImageStudio?: () => void;
}

interface ModeOption {
  id: AiMode;
  title: string;
  badge?: string;
  description: string;
}

export const ModelEffortSheet: React.FC<ModelEffortSheetProps> = ({
  isOpen,
  onClose,
  activeMode,
  onSelectMode,
  effort,
  onSelectEffort,
  onOpenImageStudio,
}) => {
  const { isEn } = useLanguage();
  const [showEffortOptions, setShowEffortOptions] = useState(false);
  const [showMoreModels, setShowMoreModels] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const primaryModes: ModeOption[] = [
    {
      id: 'thinking',
      title: isEn ? 'Maria Research' : 'Maria Riset',
      badge: isEn ? 'Deep' : 'Mendalam',
      description: isEn
        ? 'For your toughest challenges and deep analysis'
        : 'Untuk tantangan terberat & analisis mendalam',
    },
    {
      id: 'general',
      title: 'Maria 4',
      description: isEn
        ? 'For complex work and everyday tasks'
        : 'Untuk pekerjaan kompleks dan tugas sehari-hari',
    },
    {
      id: 'search',
      title: 'Maria Web',
      badge: isEn ? 'Live' : 'Web',
      description: isEn
        ? 'Most accurate with live web search'
        : 'Paling efisien dengan pencarian web langsung',
    },
    {
      id: 'fast',
      title: isEn ? 'Maria Fast' : 'Maria Cepat',
      description: isEn ? 'Fastest for quick answers' : 'Tercepat untuk jawaban cepat',
    },
  ];

  const extraModes: ModeOption[] = [
    {
      id: 'science',
      title: isEn ? 'Maria Science' : 'Maria Sains',
      badge: isEn ? 'Lab' : 'Sains',
      description: isEn
        ? 'Formulas, citations, and technical reasoning'
        : 'Rumus, riset ilmiah, dan analisis teknis',
    },
    {
      id: 'maps',
      title: isEn ? 'Maria Maps' : 'Maria Peta',
      description: isEn
        ? 'Places, directions, and nearby discovery'
        : 'Lokasi, rute, dan tempat terdekat',
    },
    {
      id: 'image',
      title: isEn ? 'Image AI (Flux)' : 'Gambar AI (Flux)',
      badge: '5/hari',
      description: isEn
        ? 'Generate illustrations via Cloudflare Flux & Gemini'
        : 'Buat ilustrasi via Cloudflare Flux & Gemini',
    },
  ];

  const effortChoices: Array<{ id: ThinkingEffort; label: string; hint: string }> = [
    { id: 'low', label: isEn ? 'Low' : 'Rendah', hint: isEn ? 'Quick' : 'Singkat' },
    { id: 'medium', label: isEn ? 'Medium' : 'Sedang', hint: isEn ? 'Balanced' : 'Seimbang' },
    { id: 'high', label: isEn ? 'High' : 'Tinggi', hint: isEn ? 'Thorough' : 'Mendalam' },
  ];

  const handlePickMode = (mode: AiMode) => {
    onSelectMode(mode);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/55 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Select AI Model and Effort' : 'Pilih Model dan Upaya AI'}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] bg-white dark:bg-[#1a1b1f] border-t sm:border border-slate-200 dark:border-white/10 shadow-2xl pb-safe overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span className="w-9 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-5 pt-2 pb-3 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">
            {isEn ? 'Model' : 'Model'}
          </h3>
        </div>

        <div className="max-h-[72vh] overflow-y-auto px-3 pb-4 space-y-1">
          {/* Primary Models */}
          {primaryModes.map((opt) => {
            const isSelected = activeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handlePickMode(opt.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-3 rounded-2xl text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-slate-100/90 dark:bg-white/[0.06]'
                    : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] font-medium text-slate-900 dark:text-white">
                      {opt.title}
                    </span>
                    {opt.badge && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-300">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                    {opt.description}
                  </p>
                </div>
                {isSelected && (
                  <Check className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 stroke-[2.5]" />
                )}
              </button>
            );
          })}

          <div className="my-2 border-t border-slate-200/80 dark:border-white/10 mx-2" />

          {/* Effort Row (Upaya) */}
          <div>
            <button
              type="button"
              onClick={() => setShowEffortOptions((v) => !v)}
              className="w-full flex items-center justify-between gap-3 px-3 py-3 rounded-2xl text-left hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <span className="text-[15px] font-medium text-slate-900 dark:text-white">
                {isEn ? 'Effort' : 'Upaya'}
              </span>
              <span className="flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
                <span>{getEffortLabel(effort, isEn)}</span>
                {showEffortOptions ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </span>
            </button>

            {showEffortOptions && (
              <div className="px-3 pb-2 pt-1 grid grid-cols-3 gap-2">
                {effortChoices.map((choice) => {
                  const active = effort === choice.id;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => onSelectEffort(choice.id)}
                      className={`py-2 px-2.5 rounded-xl border text-center transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/60'
                          : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="text-xs font-semibold">{choice.label}</div>
                      <div className="text-[10px] opacity-75">{choice.hint}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="my-2 border-t border-slate-200/80 dark:border-white/10 mx-2" />

          {/* More Models Row (Model lainnya) */}
          <button
            type="button"
            onClick={() => setShowMoreModels((v) => !v)}
            className="w-full flex items-center justify-between gap-3 px-3 py-3 rounded-2xl text-left hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <span className="text-[15px] font-medium text-slate-900 dark:text-white">
              {isEn ? 'More models' : 'Model lainnya'}
            </span>
            {showMoreModels ? (
              <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            )}
          </button>

          {showMoreModels && (
            <div className="space-y-1 pt-0.5">
              {extraModes.map((opt) => {
                const isSelected = activeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePickMode(opt.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-100/90 dark:bg-white/[0.06]'
                        : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-slate-900 dark:text-white">
                          {opt.title}
                        </span>
                        {opt.badge && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-300">
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                        {opt.description}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 stroke-[2.5]" />
                    )}
                  </button>
                );
              })}

              {onOpenImageStudio && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenImageStudio();
                  }}
                  className="w-full px-3 py-2.5 rounded-2xl text-left text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
                >
                  {isEn ? 'Open Full Image Studio →' : 'Buka Studio Gambar Lengkap →'}
                </button>
              )}
            </div>
          )}

          {/* Helper Footer */}
          <p className="px-3 pt-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isEn
              ? 'Higher effort enables deeper reasoning on complex questions. Image mode uses Cloudflare Flux (5/day) when signed in.'
              : 'Upaya tinggi mengaktifkan penalaran lebih dalam untuk pertanyaan sulit. Mode gambar memakai Cloudflare Flux (5/hari) saat login.'}
          </p>
        </div>
      </div>
    </div>
  );
};
