import React from 'react';
import { reloadFreshShell } from '../lib/lazyRetry.ts';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Terjadi kendala tak terduga pada tampilan.';
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    console.error('Maria AI UI ErrorBoundary caught:', error, errorInfo);
    const msg = error instanceof Error ? error.message : String(error || '');
    const isStaleBundleError =
      /Invalid hook call|Cannot read properties of null \(reading '(?:useState|useEffect|useMemo|useRef|useContext|useCallback)'\)|Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk \d+ failed/i.test(
        msg
      );
    if (isStaleBundleError && typeof window !== 'undefined') {
      try {
        const key = 'maria_hook_reload_at';
        const lastReload = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - lastReload > 12000) {
          sessionStorage.setItem(key, String(Date.now()));
          void reloadFreshShell();
        }
      } catch {}
    }
  }

  private handleReload = () => {
    try {
      sessionStorage.removeItem('maria_chunk_reload_at');
      sessionStorage.removeItem('maria_hook_reload_at');
    } catch {}
    void reloadFreshShell();
  };

  private handleResetLocalCaches = () => {
    try {
      sessionStorage.removeItem('maria_chunk_reload_at');
      sessionStorage.removeItem('maria_hook_reload_at');
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('maria_cache_') || k === 'maria_offline_outbox_v1')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {}
    void reloadFreshShell();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] w-full flex items-center justify-center p-5 bg-white text-slate-900 dark:bg-[#0e0f12] dark:text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#262936] bg-slate-50/70 dark:bg-[#15171e] p-6 shadow-xl space-y-4">
            <div className="space-y-1.5">
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Tampilan Maria AI Perlu Dimuat Ulang
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Terjadi gangguan sementara pada perangkat atau browser ini. Data percakapan Anda tetap aman.
              </p>
            </div>
            {this.state.errorMessage && (
              <div className="p-2.5 rounded-xl bg-white dark:bg-[#0e1017] border border-slate-200 dark:border-[#252836] text-[11px] font-mono text-slate-500 dark:text-slate-400 break-words max-h-28 overflow-y-auto">
                {this.state.errorMessage.slice(0, 260)}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Muat Ulang
              </button>
              <button
                type="button"
                onClick={this.handleResetLocalCaches}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#2e3242] hover:bg-slate-100 dark:hover:bg-[#1e212b] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
              >
                Bersihkan Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
