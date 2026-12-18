import React, { useEffect, useState } from 'react';
import { X, Cookie, ShieldCheck, Check } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { getExternalLegalDocUrl, handleExternalLegalDocClick } from '../lib/externalDocs.ts';
import { optimizeCookies, setMicroCookie, clearOptionalMicroCookies } from '../lib/storageOptimizer.ts';

export interface CookieConsentState {
  essential: true;
  functional: boolean;
  performance: boolean;
  decision: 'accepted' | 'rejected' | 'custom' | 'dismissed';
  updatedAt: number;
}

const CONSENT_STORAGE_KEY = 'maria_cookie_consent_v1';

export function loadCookieConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.decision) {
      return {
        essential: true,
        functional: Boolean(parsed.functional),
        performance: Boolean(parsed.performance),
        decision: parsed.decision,
        updatedAt: Number(parsed.updatedAt) || Date.now(),
      };
    }
  } catch {
    // Ignore invalid stored consent
  }
  return null;
}

function saveCookieConsent(state: CookieConsentState): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors in private mode
  }
  if (state.performance) {
    optimizeCookies();
    setMicroCookie('c', state.decision === 'accepted' ? 'a' : 'c');
  } else {
    clearOptionalMicroCookies();
  }
}

interface CookieConsentBannerProps {
  isPreferencesOpen: boolean;
  onOpenPreferences: () => void;
  onClosePreferences: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  isPreferencesOpen,
  onOpenPreferences,
  onClosePreferences,
}) => {
  const { isDark } = useTheme();
  const { isEn } = useLanguage();

  const [savedConsent, setSavedConsent] = useState<CookieConsentState | null>(() => loadCookieConsent());
  const [showBanner, setShowBanner] = useState<boolean>(() => loadCookieConsent() === null);

  const [functionalEnabled, setFunctionalEnabled] = useState<boolean>(
    () => savedConsent?.functional ?? true
  );
  const [performanceEnabled, setPerformanceEnabled] = useState<boolean>(
    () => savedConsent?.performance ?? true
  );

  useEffect(() => {
    if (isPreferencesOpen) {
      const latest = loadCookieConsent();
      if (latest) {
        setSavedConsent(latest);
        setFunctionalEnabled(latest.functional);
        setPerformanceEnabled(latest.performance);
      }
    }
  }, [isPreferencesOpen]);

  const applyDecision = (next: CookieConsentState) => {
    saveCookieConsent(next);
    setSavedConsent(next);
    setFunctionalEnabled(next.functional);
    setPerformanceEnabled(next.performance);
    setShowBanner(false);
    onClosePreferences();
  };

  const handleAcceptAll = () => {
    applyDecision({
      essential: true,
      functional: true,
      performance: true,
      decision: 'accepted',
      updatedAt: Date.now(),
    });
  };

  const handleRejectAll = () => {
    applyDecision({
      essential: true,
      functional: false,
      performance: false,
      decision: 'rejected',
      updatedAt: Date.now(),
    });
  };

  const handleDismissBanner = () => {
    applyDecision({
      essential: true,
      functional: false,
      performance: false,
      decision: 'dismissed',
      updatedAt: Date.now(),
    });
  };

  const handleSavePreferences = () => {
    applyDecision({
      essential: true,
      functional: functionalEnabled,
      performance: performanceEnabled,
      decision: 'custom',
      updatedAt: Date.now(),
    });
  };

  const linkCls = `underline underline-offset-2 transition-colors ${
    isDark ? 'text-slate-200 hover:text-white' : 'text-slate-700 hover:text-slate-950'
  }`;

  return (
    <>
      {/* Floating Cookie Consent Card (Bottom-Right) */}
      {showBanner && !isPreferencesOpen && (
        <aside
          role="dialog"
          aria-label={isEn ? 'Cookie consent notice' : 'Pemberitahuan cookie'}
          className={`fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-4 sm:right-4 z-40 sm:max-w-[410px] rounded-2xl border p-4 shadow-2xl transition-all duration-200 ${
            isDark
              ? 'bg-[#17181c] border-white/12 text-slate-200'
              : 'bg-white border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <p
              className={`text-[12.5px] leading-relaxed ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {isEn ? (
                <>
                  We use essential cookies that keep Maria AI and your account sign-in working properly.
                  Optional cookies help with audio performance and display preferences — accept, reject,
                  or manage them anytime. Learn more in our{' '}
                  <a
                    href={getExternalLegalDocUrl('/cookies.html')}
                    onClick={(e) => handleExternalLegalDocClick(e, '/cookies.html')}
                    target="_blank"
                    rel="external noopener noreferrer"
                    className={linkCls}
                  >
                    Cookie Policy
                  </a>
                  ,{' '}
                  <a
                    href={getExternalLegalDocUrl('/privacy.html')}
                    onClick={(e) => handleExternalLegalDocClick(e, '/privacy.html')}
                    target="_blank"
                    rel="external noopener noreferrer"
                    className={linkCls}
                  >
                    Privacy Policy
                  </a>
                  , and{' '}
                  <a
                    href={getExternalLegalDocUrl('/terms.html')}
                    onClick={(e) => handleExternalLegalDocClick(e, '/terms.html')}
                    target="_blank"
                    rel="external noopener noreferrer"
                    className={linkCls}
                  >
                    Terms of Service
                  </a>
                  .
                </>
              ) : (
                <>
                  Kami menggunakan cookie esensial agar Maria AI dan sesi login akun Anda tetap
                  berfungsi dengan baik. Cookie opsional membantu kinerja audio serta preferensi
                  tampilan — terima, tolak, atau atur kapan saja. Pelajari lebih lanjut di{' '}
                  <a
                    href={getExternalLegalDocUrl('/cookies.html')}
                    onClick={(e) => handleExternalLegalDocClick(e, '/cookies.html')}
                    target="_blank"
                    rel="external noopener noreferrer"
                    className={linkCls}
                  >
                    Kebijakan Cookie
                  </a>
                  ,{' '}
                  <a
                    href={getExternalLegalDocUrl('/privacy.html')}
                    onClick={(e) => handleExternalLegalDocClick(e, '/privacy.html')}
                    target="_blank"
                    rel="external noopener noreferrer"
                    className={linkCls}
                  >
                    Kebijakan Privasi
                  </a>
                  , dan{' '}
                  <a
                    href={getExternalLegalDocUrl('/terms.html')}
                    onClick={(e) => handleExternalLegalDocClick(e, '/terms.html')}
                    target="_blank"
                    rel="external noopener noreferrer"
                    className={linkCls}
                  >
                    Ketentuan Layanan
                  </a>
                  .
                </>
              )}
            </p>
            <button
              type="button"
              onClick={handleDismissBanner}
              aria-label={isEn ? 'Dismiss cookie notice' : 'Tutup pemberitahuan cookie'}
              className={`p-1 rounded-lg transition-colors shrink-0 cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onOpenPreferences}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDark
                  ? 'border-white/15 bg-transparent text-slate-200 hover:bg-white/8'
                  : 'border-slate-300 bg-transparent text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isEn ? 'Cookie Settings' : 'Pengaturan Cookie'}
            </button>
            <button
              type="button"
              onClick={handleRejectAll}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDark
                  ? 'bg-white text-slate-950 hover:bg-slate-200'
                  : 'bg-slate-100 text-slate-900 hover:bg-slate-200 border border-slate-300'
              }`}
            >
              {isEn ? 'Reject All' : 'Tolak Semua'}
            </button>
            <button
              type="button"
              onClick={handleAcceptAll}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDark
                  ? 'bg-white text-slate-950 hover:bg-slate-200'
                  : 'bg-slate-950 text-white hover:bg-slate-800'
              }`}
            >
              {isEn ? 'Accept All Cookies' : 'Terima Semua Cookie'}
            </button>
          </div>
        </aside>
      )}

      {/* Cookie Preferences Management Modal */}
      {isPreferencesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Cookie Settings' : 'Pengaturan Cookie'}
        >
          <div
            className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden ${
              isDark
                ? 'bg-[#14161d] border-white/12 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
                isDark ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-white/10 text-slate-100' : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <Cookie className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold truncate">
                    {isEn ? 'Cookie & Privacy Preferences' : 'Pengaturan Cookie & Privasi'}
                  </h2>
                  <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isEn
                      ? 'Maria AI uses zero third-party ad tracking cookies.'
                      : 'Maria AI bebas dari cookie pelacak iklan pihak ketiga.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClosePreferences}
                aria-label={isEn ? 'Close' : 'Tutup'}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[70vh] overflow-y-auto">
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isEn ? (
                  <>
                    Choose which optional storage categories you want to allow. Read full details in our{' '}
                    <a
                      href={getExternalLegalDocUrl('/cookies.html')}
                      onClick={(e) => handleExternalLegalDocClick(e, '/cookies.html')}
                      target="_blank"
                      rel="external noopener noreferrer"
                      className={linkCls}
                    >
                      Cookie Policy
                    </a>{' '}
                    and{' '}
                    <a
                      href={getExternalLegalDocUrl('/privacy.html')}
                      onClick={(e) => handleExternalLegalDocClick(e, '/privacy.html')}
                      target="_blank"
                      rel="external noopener noreferrer"
                      className={linkCls}
                    >
                      Privacy Policy
                    </a>
                    .
                  </>
                ) : (
                  <>
                    Pilih kategori penyimpanan opsional yang ingin Anda izinkan. Baca rincian lengkapnya di{' '}
                    <a
                      href={getExternalLegalDocUrl('/cookies.html')}
                      onClick={(e) => handleExternalLegalDocClick(e, '/cookies.html')}
                      target="_blank"
                      rel="external noopener noreferrer"
                      className={linkCls}
                    >
                      Kebijakan Cookie
                    </a>{' '}
                    dan{' '}
                    <a
                      href={getExternalLegalDocUrl('/privacy.html')}
                      onClick={(e) => handleExternalLegalDocClick(e, '/privacy.html')}
                      target="_blank"
                      rel="external noopener noreferrer"
                      className={linkCls}
                    >
                      Kebijakan Privasi
                    </a>
                    .
                  </>
                )}
              </p>

              {/* Category 1: Essential (Always On) */}
              <div
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-4 ${
                  isDark ? 'bg-[#1a1d26] border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="text-xs font-semibold">
                      {isEn ? 'Essential Cookies' : 'Cookie Esensial (Wajib)'}
                    </span>
                    <span className={`text-[11px] font-medium ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                      {isEn ? 'Always active' : 'Selalu aktif'}
                    </span>
                  </div>
                  <p className={`text-[11px] mt-1 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isEn
                      ? 'Required for Google account authentication, session security, and core chat stability.'
                      : 'Diperlukan untuk autentikasi akun Google, keamanan sesi, dan fungsi inti obrolan.'}
                  </p>
                </div>
                <div
                  aria-hidden="true"
                  className="w-9 h-5 rounded-full bg-emerald-600/80 flex items-center justify-end px-0.5 shrink-0 opacity-75"
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </div>
              </div>

              {/* Category 2: Functional Preferences */}
              <div
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-4 ${
                  isDark ? 'bg-[#1a1d26] border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">
                    {isEn ? 'Functional Preferences' : 'Preferensi & Fungsionalitas'}
                  </div>
                  <p className={`text-[11px] mt-1 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isEn
                      ? 'Remembers your theme, accent color, voice persona, and response style preferences.'
                      : 'Menyimpan tema, warna aksen, karakter suara, serta preferensi gaya jawaban Maria.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={functionalEnabled}
                  aria-label={isEn ? 'Toggle functional cookies' : 'Aktifkan cookie fungsional'}
                  onClick={() => setFunctionalEnabled((v) => !v)}
                  className={`w-9 h-5 rounded-full transition-colors flex items-center px-0.5 shrink-0 cursor-pointer ${
                    functionalEnabled
                      ? 'bg-blue-600 justify-end'
                      : isDark
                        ? 'bg-slate-700 justify-start'
                        : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </button>
              </div>

              {/* Category 3: Performance & Audio Cache */}
              <div
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-4 ${
                  isDark ? 'bg-[#1a1d26] border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">
                    {isEn ? 'Performance & Audio Cache' : 'Kinerja & Cache Audio'}
                  </div>
                  <p className={`text-[11px] mt-1 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isEn
                      ? 'Uses compact 1-byte micro-cookies and local audio caching for faster voice playback.'
                      : 'Menggunakan micro-cookie 1-byte dan cache audio lokal untuk pemutaran suara lebih cepat.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={performanceEnabled}
                  aria-label={isEn ? 'Toggle performance cookies' : 'Aktifkan cookie kinerja'}
                  onClick={() => setPerformanceEnabled((v) => !v)}
                  className={`w-9 h-5 rounded-full transition-colors flex items-center px-0.5 shrink-0 cursor-pointer ${
                    performanceEnabled
                      ? 'bg-blue-600 justify-end'
                      : isDark
                        ? 'bg-slate-700 justify-start'
                        : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </button>
              </div>
            </div>

            <div
              className={`px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-2 ${
                isDark ? 'border-white/10 bg-[#12141a]' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <button
                type="button"
                onClick={handleRejectAll}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isDark
                    ? 'border-white/15 text-slate-300 hover:bg-white/8'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isEn ? 'Reject All' : 'Tolak Semua'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSavePreferences}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                    isDark
                      ? 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Save Preferences' : 'Simpan Pilihan'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isDark
                      ? 'bg-white text-slate-950 hover:bg-slate-200'
                      : 'bg-slate-950 text-white hover:bg-slate-800'
                  }`}
                >
                  {isEn ? 'Accept All' : 'Terima Semua'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
