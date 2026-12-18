import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Check,
  Minus,
  CheckCircle2,
  Telescope,
  Info,
  ArrowDown,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.tsx';

export type MariaPlanTier = 'free' | 'plus' | 'pro' | 'ultra';
export type ProMultiplier = 100 | 200 | 500;

interface MariaPlusModalProps {
  isOpen: boolean;
  onClose: () => void;
  isPlus: boolean;
  currentPlan?: MariaPlanTier;
  proMultiplier?: ProMultiplier;
  onSelectPlan?: (plan: MariaPlanTier, proMultiplier?: ProMultiplier) => void;
  onTogglePlus?: (active: boolean) => void;
}

const PRO_TIER_CONFIG: Record<
  ProMultiplier,
  {
    priceIdr: string;
    storageLabel: string;
    responseLabelId: string;
    responseLabelEn: string;
    canvasLineId: string;
    canvasLineEn: string;
  }
> = {
  100: {
    priceIdr: 'Rp 179.000',
    storageLabel: '100 GB',
    responseLabelId: 'Prioritas Tinggi · Konteks Panjang',
    responseLabelEn: 'High Priority · Extended Context',
    canvasLineId: 'Kuota ekstra Canvas & Code, Gambar 4K, dan Proyek',
    canvasLineEn: 'Extra quota for Canvas & Code, 4K Images, and Projects',
  },
  200: {
    priceIdr: 'Rp 329.000',
    storageLabel: '250 GB',
    responseLabelId: 'Prioritas Sangat Tinggi · Latensi Rendah',
    responseLabelEn: 'Very High Priority · Low Latency',
    canvasLineId: 'Pemrosesan lebih cepat untuk Canvas & Code dan riset panjang',
    canvasLineEn: 'Faster processing for Canvas & Code and deep research',
  },
  500: {
    priceIdr: 'Rp 599.000',
    storageLabel: '500 GB',
    responseLabelId: 'Prioritas Tercepat · Kapasitas Token Tinggi',
    responseLabelEn: 'Fastest Priority · High Token Capacity',
    canvasLineId: 'Kecepatan & kuota tinggi Canvas & Code, Studio 4K, dan Audio',
    canvasLineEn: 'High speed & quota for Canvas & Code, 4K Studio, and Audio',
  },
};

type MatrixCellValue = boolean | string;

interface MatrixRow {
  label: string;
  free: MatrixCellValue;
  plus: MatrixCellValue;
  pro: MatrixCellValue;
  ultra: MatrixCellValue;
}

export const MariaPlusModal: React.FC<MariaPlusModalProps> = ({
  isOpen,
  onClose,
  isPlus,
  currentPlan,
  proMultiplier = 100,
  onSelectPlan,
  onTogglePlus,
}) => {
  const { isEn } = useLanguage();
  const [selectedProTier, setSelectedProTier] = useState<ProMultiplier>(proMultiplier);
  const [showLimitsInfo, setShowLimitsInfo] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    type: 'success' | 'info';
    text: string;
  } | null>(null);
  const matrixSectionRef = useRef<HTMLDivElement | null>(null);

  const activeTier: MariaPlanTier = currentPlan || (isPlus ? 'plus' : 'free');

  useEffect(() => {
    if (isOpen) {
      setSelectedProTier(proMultiplier);
      setShowLimitsInfo(false);
      setFeedbackMsg(null);
    }
  }, [isOpen, proMultiplier]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const planDisplayName = (tier: MariaPlanTier, mult?: ProMultiplier) => {
    if (tier === 'ultra') return 'Maria Ultra';
    if (tier === 'plus') return 'Maria Plus';
    if (tier === 'pro') return `Maria Pro ${mult || selectedProTier}`;
    return isEn ? 'Maria Free' : 'Maria Gratis';
  };

  const applyPlan = (tier: MariaPlanTier, mult?: ProMultiplier) => {
    if (onSelectPlan) {
      onSelectPlan(tier, mult);
    } else if (onTogglePlus) {
      onTogglePlus(tier !== 'free');
    }

    const label = planDisplayName(tier, mult);
    setFeedbackMsg({
      type: 'success',
      text:
        tier === 'free'
          ? isEn
            ? 'Switched to Maria Free Plan.'
            : 'Berhasil beralih ke Paket Gratis.'
          : isEn
            ? `${label} is now active on your account.`
            : `${label} berhasil diaktifkan pada akun Anda.`,
    });

    setTimeout(() => {
      setFeedbackMsg(null);
      onClose();
    }, 1150);
  };

  const handleRestoreSubscription = () => {
    try {
      const raw = localStorage.getItem('maria_subscription_backup');
      if (raw) {
        const parsed = JSON.parse(raw) as {
          plan?: MariaPlanTier | 'go';
          proMultiplier?: ProMultiplier;
        };
        if (parsed.plan && parsed.plan !== 'free') {
          const normalizedPlan: MariaPlanTier = parsed.plan === 'go' ? 'ultra' : parsed.plan;
          const restoredMult = parsed.proMultiplier || 100;
          if (normalizedPlan === 'pro') {
            setSelectedProTier(restoredMult);
          }
          if (onSelectPlan) {
            onSelectPlan(normalizedPlan, restoredMult);
          } else {
            onTogglePlus?.(true);
          }
          setFeedbackMsg({
            type: 'success',
            text: isEn
              ? `Restored subscription: ${planDisplayName(normalizedPlan, restoredMult)}.`
              : `Langganan dipulihkan: ${planDisplayName(normalizedPlan, restoredMult)}.`,
          });
          return;
        }
      }
    } catch {}

    if (activeTier !== 'free') {
      setFeedbackMsg({
        type: 'success',
        text: isEn
          ? `Your ${planDisplayName(activeTier, proMultiplier)} subscription is already active.`
          : `Langganan ${planDisplayName(activeTier, proMultiplier)} Anda sudah aktif.`,
      });
    } else {
      setFeedbackMsg({
        type: 'info',
        text: isEn
          ? 'No previous active subscription found on this device.'
          : 'Tidak ditemukan langganan aktif sebelumnya di perangkat ini.',
      });
    }
  };

  const activeProData = PRO_TIER_CONFIG[selectedProTier];

  const comparisonMatrixRows: MatrixRow[] = [
    {
      label: isEn
        ? 'Standard response (Gemini 3.1 Lite · token-saver)'
        : 'Respon standar (Gemini 3.1 Lite · hemat token)',
      free: true,
      plus: true,
      pro: true,
      ultra: true,
    },
    {
      label: isEn
        ? 'Deep response (Gemini 4 Hydrogen · calibrated context)'
        : 'Respon mendalam (Gemini 4 Hydrogen · konteks terukur)',
      free: false,
      plus: isEn ? '3x Quota' : 'Kuota 3x',
      pro: isEn ? 'Priority' : 'Prioritas',
      ultra: isEn ? 'Max Peak' : 'Maksimal',
    },
    {
      label: isEn
        ? 'Maria Live (Real-time Voice & Video)'
        : 'Maria Live (Suara & Video Real-time)',
      free: false,
      plus: true,
      pro: isEn ? 'Priority' : 'Prioritas',
      ultra: isEn ? 'HD · 0 Queue' : 'HD · 0 Antre',
    },
    {
      label: 'Deep Research & Science Scout',
      free: false,
      plus: true,
      pro: isEn ? 'Extended' : 'Ekstra',
      ultra: isEn ? 'Unlimited' : 'Tertinggi',
    },
    {
      label: isEn
        ? '4K Image Studio & Music/Voice'
        : 'Studio Gambar 4K & Music/Voice',
      free: false,
      plus: true,
      pro: isEn ? 'Fast' : 'Cepat',
      ultra: isEn ? 'Priority' : 'Prioritas',
    },
    {
      label: isEn ? 'Canvas & Code + Projects' : 'Canvas & Code + Proyek',
      free: false,
      plus: true,
      pro: isEn ? 'Extended' : 'Ekstra',
      ultra: isEn ? 'Full' : 'Penuh',
    },
    {
      label: isEn
        ? 'Auto Memory & Cloud Sync'
        : 'Memori Otomatis & Sinkronisasi Cloud',
      free: false,
      plus: true,
      pro: isEn ? 'Deep' : 'Mendalam',
      ultra: isEn ? 'Full Sync' : 'Penuh',
    },
    {
      label: isEn
        ? 'Cloud Storage & Exclusive Themes'
        : 'Penyimpanan Cloud & Tema Eksklusif',
      free: '512 MB',
      plus: '50 GB',
      pro: activeProData.storageLabel,
      ultra: '1 TB',
    },
  ];

  const renderMatrixCell = (
    value: MatrixCellValue,
    tier: MariaPlanTier
  ) => {
    if (typeof value === 'string') {
      const colorClass =
        tier === 'ultra'
          ? 'text-indigo-600 dark:text-indigo-300 font-semibold'
          : tier === 'pro'
            ? 'text-slate-900 dark:text-white font-semibold'
            : tier === 'plus'
              ? 'text-[#2b7fff] font-semibold'
              : 'text-slate-600 dark:text-neutral-300 font-medium';
      return (
        <span className={`text-[11px] sm:text-xs tabular-nums whitespace-nowrap ${colorClass}`}>
          {value}
        </span>
      );
    }

    if (value) {
      const iconColor =
        tier === 'free'
          ? 'text-slate-500 dark:text-neutral-400'
          : tier === 'plus'
            ? 'text-[#2b7fff]'
            : tier === 'pro'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-indigo-600 dark:text-indigo-400';
      return <Check className={`w-4 h-4 ${iconColor}`} strokeWidth={2.5} />;
    }

    return <Minus className="w-3.5 h-3.5 text-slate-300 dark:text-neutral-600" strokeWidth={2} />;
  };

  const scrollToMatrix = () => {
    matrixSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Compare Maria Plans' : 'Bandingkan Paket Maria'}
      className="fixed inset-0 z-50 bg-white dark:bg-[#050507] text-slate-900 dark:text-white flex flex-col overflow-y-auto overflow-x-hidden select-none animate-in fade-in duration-150"
    >
      {/* Top Bar */}
      <div className="sticky top-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-8 py-2.5 bg-white/90 dark:bg-[#050507]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.06]">
        <div className="text-xs text-slate-500 dark:text-neutral-400 whitespace-nowrap shrink-0">
          {isEn ? 'Active:' : 'Aktif:'}{' '}
          <span className="font-semibold text-slate-900 dark:text-white">
            {planDisplayName(activeTier, proMultiplier)}
          </span>
        </div>

        <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
          {isEn ? 'Compare Maria Plans' : 'Bandingkan Paket Maria'}
        </h2>

        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close' : 'Tutup'}
          className="min-h-[44px] min-w-[44px] rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#1a1b20] dark:hover:bg-[#262830] text-slate-700 dark:text-neutral-200 flex items-center justify-center transition cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Feedback Banner */}
      {feedbackMsg && (
        <div className="w-full max-w-2xl mx-auto px-4 pt-3 z-20">
          <div
            className={`px-4 py-3 rounded-2xl border flex items-center gap-2.5 text-xs sm:text-sm ${
              feedbackMsg.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                : 'bg-slate-100 dark:bg-[#15171e] border-slate-200 dark:border-white/10 text-slate-700 dark:text-neutral-200'
            }`}
          >
            {feedbackMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
            <span className="font-medium">{feedbackMsg.text}</span>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <div className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
        {/* SECTION 1: Sparkle Hero Header (Preserved from Overview) */}
        <div className="text-center max-w-xl mx-auto space-y-2.5">
          <div className="flex items-center justify-center mb-2">
            <svg
              className="w-10 h-10 text-[#2b7fff]"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M10.5 2.25c.3-.85 1.5-.85 1.8 0l1.45 4.18a4.5 4.5 0 0 0 2.82 2.82l4.18 1.45c.85.3.85 1.5 0 1.8l-4.18 1.45a4.5 4.5 0 0 0-2.82 2.82l-1.45 4.18c-.3.85-1.5.85-1.8 0l-1.45-4.18a4.5 4.5 0 0 0-2.82-2.82L2.05 12.5c-.85-.3-.85-1.5 0-1.8l4.18-1.45a4.5 4.5 0 0 0 2.82-2.82L10.5 2.25Zm8.25 1.5c.2-.55.98-.55 1.18 0l.42 1.19c.2.55.63.98 1.18 1.18l1.19.42c.55.2.55.98 0 1.18l-1.19.42c-.55.2-.98.63-1.18 1.18l-.42 1.19c-.2.55-.98.55-1.18 0l-.42-1.19a1.8 1.8 0 0 0-1.18-1.18l-1.19-.42c-.55-.2-.55-.98 0-1.18l1.19-.42c.55-.2.98-.63 1.18-1.18l.42-1.19Z" />
            </svg>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
            {isEn ? 'Choose Your Maria Plan' : 'Dapatkan Paket Maria'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-neutral-400 leading-relaxed">
            {isEn
              ? 'Higher response quality, automatic memory sync, creative studios, and up to 1 TB cloud storage across 4 plan tiers'
              : 'Kualitas respon lebih tinggi, memori otomatis, studio kreatif Maria AI, dan penyimpanan hingga 1 TB dalam 4 pilihan paket'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={scrollToMatrix}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-[#2b7fff] hover:text-blue-700 dark:hover:text-blue-300 underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              <span>{isEn ? 'Jump to full 4-plan comparison table' : 'Lihat tabel perbandingan 4 paket'}</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* SECTION 2: 4 Plan Cards Side-by-Side (Gratis, Plus, Pro, Ultra) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
          {/* PLAN 1: Maria Gratis */}
          <div
            className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
              activeTier === 'free'
                ? 'border-blue-500/70 bg-blue-50/35 dark:bg-[#131722] dark:border-blue-500/60'
                : 'border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-[#121317]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 min-h-[34px]">
                <h3 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                  {isEn ? 'Maria Free' : 'Maria Gratis'}
                </h3>
                {activeTier === 'free' && (
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                    {isEn ? 'Active' : 'Aktif'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-neutral-400 mt-1 leading-relaxed min-h-[42px]">
                {isEn
                  ? 'Token-saver everyday chat, core assistant, and essential 512 MB cloud storage'
                  : 'Obrolan harian hemat token, asisten inti, dan penyimpanan dasar 512 MB'}
              </p>

              <div className="mt-4 mb-4 flex items-baseline gap-1">
                <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-950 dark:text-white">
                  Rp 0
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                  /{isEn ? 'month' : 'bulan'}
                </span>
              </div>

              {/* Tier Quality Specs (Single-elevation tinted block, no nested border) */}
              <div className="mb-4 grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] text-[11.5px]">
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Response' : 'Kualitas Respon'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                    {isEn ? 'Lite · Token Saver' : 'Standar · Hemat Token'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Storage' : 'Penyimpanan'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                    512 MB Cloud
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => applyPlan('free')}
                className={`w-full h-11 px-4 rounded-full font-semibold text-xs sm:text-sm flex items-center justify-center transition active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                  activeTier === 'free'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-900 dark:bg-white/10 dark:hover:bg-white/15 dark:text-white'
                }`}
              >
                {activeTier === 'free'
                  ? isEn
                    ? 'Current Plan (Free)'
                    : 'Paket Aktif (Gratis)'
                  : isEn
                    ? 'Switch to Free'
                    : 'Gunakan Paket Gratis'}
              </button>

              <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.07]">
                <p className="text-xs font-medium text-slate-500 dark:text-neutral-400 mb-3">
                  {isEn ? 'Included essentials:' : 'Manfaat dasar paket Gratis:'}
                </p>
                <ul className="space-y-2.5 text-[13px] text-slate-800 dark:text-neutral-200">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Gemini 3.1 Flash Lite token-calibrated responses'
                        : 'Respon cepat Gemini 3.1 Flash Lite hemat token'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Standard chat history & basic file attachments'
                        : 'Obrolan harian & lampiran dokumen ringan'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? '512 MB library & device sync storage'
                        : 'Penyimpanan pustaka & sinkronisasi 512 MB'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Adaptive cyber-defense & encrypted session'
                        : 'Keamanan adaptif & sesi obrolan terenkripsi'}
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* PLAN 2: Maria Plus */}
          <div
            className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
              activeTier === 'plus'
                ? 'border-blue-500/70 bg-blue-50/35 dark:bg-[#131722] dark:border-blue-500/60'
                : 'border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-[#121317]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 min-h-[34px]">
                <h3 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                  Maria Plus
                </h3>
                {activeTier === 'plus' && (
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                    {isEn ? 'Active' : 'Aktif'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-neutral-400 mt-1 leading-relaxed min-h-[42px]">
                {isEn
                  ? 'Balanced deep AI responses, 50 GB storage, and full creative studios'
                  : 'Respon AI mendalam, penyimpanan 50 GB, dan seluruh studio kreatif'}
              </p>

              <div className="mt-4 mb-4 flex items-baseline gap-1">
                <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-950 dark:text-white">
                  Rp 69.000
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                  /{isEn ? 'month' : 'bulan'}
                </span>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] text-[11.5px]">
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Response' : 'Kualitas Respon'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                    {isEn ? 'Deep · 3x Quota' : 'Cerdas · Kuota 3x'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Storage' : 'Penyimpanan'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                    50 GB Cloud
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => applyPlan('plus')}
                className={`w-full h-11 px-4 rounded-full font-semibold text-xs sm:text-sm flex items-center justify-center transition active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                  activeTier === 'plus'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black'
                }`}
              >
                {activeTier === 'plus'
                  ? isEn
                    ? 'Current Plan (Plus)'
                    : 'Paket Aktif (Plus)'
                  : isEn
                    ? 'Upgrade to Plus'
                    : 'Upgrade ke Plus'}
              </button>

              <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.07]">
                <p className="text-xs font-medium text-slate-500 dark:text-neutral-400 mb-3">
                  {isEn ? 'Everything in Free, plus:' : 'Semua manfaat paket Gratis, ditambah:'}
                </p>
                <ul className="space-y-2.5 text-[13px] text-slate-800 dark:text-neutral-200">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Gemini 4 Hydrogen & Auto Long-Term Memory'
                        : 'Respon Gemini 4 Hydrogen & Memori Otomatis'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Deep Research, Science Scout, Music & Canvas Code'
                        : 'Deep Research, Science Scout, Music & Canvas Code'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? '4K Image Studio, Maria Live & Exclusive Themes'
                        : 'Studio Gambar 4K, Maria Live & Tema Aksen Eksklusif'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? '50 GB Web-Android Library & Media Sync'
                        : 'Penyimpanan Pustaka & Sinkronisasi Cloud 50 GB'}
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* PLAN 3: Maria Pro (with 100 | 200 | 500 segmented selector) */}
          <div
            className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
              activeTier === 'pro'
                ? 'border-blue-500/70 bg-blue-50/35 dark:bg-[#131722] dark:border-blue-500/60'
                : 'border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-[#121317]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 min-h-[34px]">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white truncate">
                    Maria Pro
                  </h3>
                  {activeTier === 'pro' && proMultiplier === selectedProTier && (
                    <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                      {isEn ? 'Active' : 'Aktif'}
                    </span>
                  )}
                </div>

                {/* Interactive 100 | 200 | 500 Segmented Selector */}
                <div
                  role="tablist"
                  aria-label={isEn ? 'Pro Capacity Tier' : 'Tingkat Kapasitas Pro'}
                  className="inline-flex items-center p-1 rounded-xl bg-slate-200/80 dark:bg-[#1b1d24] shrink-0"
                >
                  {([100, 200, 500] as ProMultiplier[]).map((tierVal) => {
                    const selected = selectedProTier === tierVal;
                    return (
                      <button
                        key={tierVal}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setSelectedProTier(tierVal)}
                        className={`min-h-[28px] px-2 rounded-lg text-xs font-semibold tabular-nums transition-all cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-white dark:bg-[#2c2f3a] text-slate-950 dark:text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {tierVal}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-neutral-400 mt-1 leading-relaxed min-h-[42px]">
                {isEn
                  ? 'High-priority reasoning, larger storage, and accelerated coding & research'
                  : 'Prioritas respon tinggi, penyimpanan besar, dan akselerasi coding & riset'}
              </p>

              <div className="mt-4 mb-4 flex items-baseline gap-1">
                <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-950 dark:text-white">
                  {activeProData.priceIdr}
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                  /{isEn ? 'month' : 'bulan'}
                </span>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] text-[11.5px]">
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Response' : 'Kualitas Respon'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                    {isEn ? activeProData.responseLabelEn : activeProData.responseLabelId}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Storage' : 'Penyimpanan'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                    {activeProData.storageLabel} Cloud
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => applyPlan('pro', selectedProTier)}
                className={`w-full h-11 px-4 rounded-full font-semibold text-xs sm:text-sm flex items-center justify-center transition active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                  activeTier === 'pro' && proMultiplier === selectedProTier
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black'
                }`}
              >
                {activeTier === 'pro' && proMultiplier === selectedProTier
                  ? isEn
                    ? `Current Plan (Pro ${selectedProTier})`
                    : `Paket Aktif (Pro ${selectedProTier})`
                  : isEn
                    ? `Upgrade to Pro ${selectedProTier}`
                    : 'Tingkatkan ke Pro'}
              </button>

              <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.07]">
                <p className="text-xs font-medium text-slate-500 dark:text-neutral-400 mb-3">
                  {isEn ? 'Everything in Plus, as well as:' : 'Semua yang ada di Plus, ditambah:'}
                </p>
                <ul className="space-y-2.5 text-[13px] text-slate-800 dark:text-neutral-200">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Full-reasoning Gemini 4 Hydrogen & Science Scout priority'
                        : 'Prioritas penuh Gemini 4 Hydrogen & Science Scout'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Uninterrupted Maria Live voice & video call sessions'
                        : 'Sesi Maria Live (Suara & Video) prioritas bebas antrean'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn ? activeProData.canvasLineEn : activeProData.canvasLineId}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? `${activeProData.storageLabel} Library, Video & File Cloud storage`
                        : `Penyimpanan Pustaka, Video & Berkas ${activeProData.storageLabel}`}
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* PLAN 4: Maria Ultra */}
          <div
            className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
              activeTier === 'ultra'
                ? 'border-blue-500/70 bg-blue-50/35 dark:bg-[#131722] dark:border-blue-500/60'
                : 'border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-[#121317]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 min-h-[34px]">
                <h3 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                  Maria Ultra
                </h3>
                {activeTier === 'ultra' && (
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                    {isEn ? 'Active' : 'Aktif'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-neutral-400 mt-1 leading-relaxed min-h-[42px]">
                {isEn
                  ? 'Peak response quality, dedicated zero-queue lane, and 1 TB cloud storage'
                  : 'Kualitas respon puncak, jalur khusus tanpa antrean, dan storage 1 TB'}
              </p>

              <div className="mt-4 mb-4 flex items-baseline gap-1">
                <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-950 dark:text-white">
                  Rp 899.000
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                  /{isEn ? 'month' : 'bulan'}
                </span>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] text-[11.5px]">
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Response' : 'Kualitas Respon'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                    {isEn ? 'Peak · Zero Queue' : 'Puncak · Tanpa Antrean'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-neutral-400 font-medium">
                    {isEn ? 'Storage' : 'Penyimpanan'}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                    1 TB Cloud
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => applyPlan('ultra')}
                className={`w-full h-11 px-4 rounded-full font-semibold text-xs sm:text-sm flex items-center justify-center transition active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                  activeTier === 'ultra'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black'
                }`}
              >
                {activeTier === 'ultra'
                  ? isEn
                    ? 'Current Plan (Ultra)'
                    : 'Paket Aktif (Ultra)'
                  : isEn
                    ? 'Upgrade to Ultra'
                    : 'Upgrade ke Ultra'}
              </button>

              <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-white/[0.07]">
                <p className="text-xs font-medium text-slate-500 dark:text-neutral-400 mb-3">
                  {isEn ? 'Everything in Pro, plus:' : 'Semua yang ada di Pro, ditambah:'}
                </p>
                <ul className="space-y-2.5 text-[13px] text-slate-800 dark:text-neutral-200">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Dedicated ultra-low latency Gemini 4 Hydrogen & maximum context'
                        : 'Jalur khusus Gemini 4 Hydrogen latensi terendah & konteks maksimal'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Unlimited Maria Live HD, 4K Studio, Music & Deep Research'
                        : 'Akses tertinggi Maria Live HD, Studio 4K, Music & Deep Research'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? '1 TB Cloud storage, cross-device history & priority backup'
                        : 'Penyimpanan Cloud 1 TB, riwayat penuh & backup prioritas'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#2b7fff] shrink-0 mt-0.5" strokeWidth={2.5} />
                    <span>
                      {isEn
                        ? 'Early access to upcoming Plugins, Connectors & security suite'
                        : 'Akses awal Plugins/Konektor mendatang & perlindungan privasi penuh'}
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 3: 4-Tier Feature Comparison Matrix (Preserved & Expanded to 4 Columns) */}
        <div
          ref={matrixSectionRef}
          className="max-w-4xl mx-auto rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#121318] overflow-hidden"
        >
          {/* Top Blue Promo Banner */}
          <div className="bg-[#0b4784] dark:bg-[#0d4a88] px-4 sm:px-6 py-3 flex items-center gap-2.5 text-xs font-medium text-blue-50">
            <Telescope className="w-4 h-4 text-blue-200 shrink-0" />
            <span className="leading-snug">
              {isEn
                ? 'Scale smoothly across 4 tiers: Gemini 4 Hydrogen quota starts at 3x in Plus up to zero-queue 1 TB in Ultra'
                : 'Skalakan dari kuota Gemini 4 Hydrogen 3x di Plus hingga jalur khusus tanpa antrean & storage 1 TB di Ultra'}
            </span>
          </div>

          {/* 4-Column Comparison Table */}
          <div className="overflow-x-auto">
            <div className="min-w-[540px] px-4 sm:px-6 pt-4 pb-3">
              <div className="grid grid-cols-[1.6fr_repeat(4,minmax(68px,1fr))] items-center pb-3 text-xs font-semibold border-b border-slate-200/80 dark:border-white/[0.08]">
                <span className="text-slate-500 dark:text-neutral-400">
                  {isEn ? 'Features' : 'Fitur'}
                </span>
                <span className="text-center text-slate-600 dark:text-neutral-300">
                  {isEn ? 'Free' : 'Gratis'}
                </span>
                <span className="text-center text-[#2b7fff]">Plus</span>
                <span className="text-center text-blue-600 dark:text-blue-400">
                  Pro {selectedProTier}
                </span>
                <span className="text-center text-indigo-600 dark:text-indigo-400">
                  Ultra
                </span>
              </div>

              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                {comparisonMatrixRows.map((row) => (
                  <div
                    key={row.label}
                    className="grid grid-cols-[1.6fr_repeat(4,minmax(68px,1fr))] items-center py-3 text-[13px] hover:bg-slate-100/60 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <span className="text-slate-800 dark:text-neutral-100 pr-3 leading-snug">
                      {row.label}
                    </span>
                    <div className="flex items-center justify-center">
                      {renderMatrixCell(row.free, 'free')}
                    </div>
                    <div className="flex items-center justify-center">
                      {renderMatrixCell(row.plus, 'plus')}
                    </div>
                    <div className="flex items-center justify-center">
                      {renderMatrixCell(row.pro, 'pro')}
                    </div>
                    <div className="flex items-center justify-center">
                      {renderMatrixCell(row.ultra, 'ultra')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 4: Footer Actions & Token/Engine Disclosure */}
        <div className="pt-1 pb-6 flex flex-col items-center gap-2 text-center">
          {showLimitsInfo && (
            <div className="w-full max-w-3xl mb-2 p-4 rounded-2xl bg-slate-100 dark:bg-[#121318] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-600 dark:text-neutral-300 text-left space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-white">
                {isEn
                  ? 'Engine Routing, Token Calibration & Pricing Breakdown'
                  : 'Rincian Engine AI, Kalibrasi Token & Biaya Layanan Tiap Paket'}
              </div>
              <p>
                {isEn
                  ? 'Free (Rp 0/mo): Gemini 3.1 Flash Lite token-saver context & 512 MB storage. Plus (Rp 69k/mo): Gemini 4 Hydrogen + Lite hybrid (3x quota), Deep Research, Maria Live, 4K Studio & 50 GB storage. Pro (Rp 179k / 329k / 599k/mo): Extended history & token budget with 100 GB / 250 GB / 500 GB storage. Ultra (Rp 899k/mo): Peak zero-queue Gemini 4 Hydrogen context & 1 TB cloud storage. API token & history truncation automatically adapt to the active model engine to prevent rate limits.'
                  : 'Gratis (Rp 0/bln): Gemini 3.1 Flash Lite hemat token & 512 MB storage. Plus (Rp 69 rb/bln): Gemini 4 Hydrogen + Lite (kuota 3x), Deep Research, Maria Live, Studio 4K & 50 GB. Pro (Rp 179 rb / 329 rb / 599 rb/bln): prioritas tinggi, konteks lebih panjang, & storage 100 GB / 250 GB / 500 GB. Ultra (Rp 899 rb/bln): kapasitas konteks maksimal tanpa antrean & 1 TB storage. Pemakaian token API, panjang riwayat chat, dan memori otomatis dikalibrasi mengikuti model engine AI aktif agar tidak boros kuota & tetap stabil.'}
              </p>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-neutral-400">
            {isEn
              ? 'Paid plans auto-renew monthly. Cancel anytime.'
              : 'Paket berbayar diperpanjang otomatis setiap bulan. Batalkan kapan saja.'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={handleRestoreSubscription}
              className="min-h-[44px] px-3 text-sm font-semibold text-slate-800 hover:text-slate-950 dark:text-neutral-100 dark:hover:text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              {isEn ? 'Restore subscription' : 'Pulihkan langganan'}
            </button>

            <button
              type="button"
              onClick={() => setShowLimitsInfo((prev) => !prev)}
              className="min-h-[44px] px-3 text-xs text-slate-500 hover:text-slate-800 dark:text-neutral-400 dark:hover:text-neutral-200 underline underline-offset-4 cursor-pointer transition-colors whitespace-nowrap"
            >
              {isEn ? 'Limits apply' : 'Batasan berlaku'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
