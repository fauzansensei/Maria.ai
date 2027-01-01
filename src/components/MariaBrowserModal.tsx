import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Search,
  Globe,
  ExternalLink,
  X,
  Lock,
  AlertCircle,
  MessageSquare,
  Link2,
  Loader2,
} from 'lucide-react';
import { authFetch } from '../lib/security.ts';
import { useLanguage } from '../context/LanguageContext.tsx';

interface BrowserReaderBlock {
  type: 'heading' | 'paragraph' | 'list';
  text: string;
}

interface BrowserLink {
  title: string;
  url: string;
}

interface BrowserPageData {
  url: string;
  finalUrl: string;
  domain: string;
  siteName: string;
  title: string;
  description: string;
  excerpt: string;
  contentType: string;
  status: number;
  fetchedAt: string;
  blocks: BrowserReaderBlock[];
  text: string;
  links: BrowserLink[];
}

interface BrowserSearchItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

interface BrowserSearchData {
  query: string;
  summary: string;
  results: BrowserSearchItem[];
  searchedAt: string;
}

type HistoryEntry =
  | { kind: 'home'; label: string }
  | { kind: 'search'; query: string; label: string }
  | { kind: 'page'; url: string; label: string };

export interface MariaBrowserModalProps {
  isOpen: boolean;
  initialUrl?: string | null;
  initialQuery?: string | null;
  onClose: () => void;
  onAskMariaWithContext: (prompt: string, webSearch?: boolean) => void;
}

function isSafeHttpLink(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function looksLikeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) return true;
  return false;
}

export const MariaBrowserModal: React.FC<MariaBrowserModalProps> = ({
  isOpen,
  initialUrl,
  initialQuery,
  onClose,
  onAskMariaWithContext,
}) => {
  const { isEn } = useLanguage();
  const [addressInput, setAddressInput] = useState('');
  const [history, setHistory] = useState<HistoryEntry[]>([{ kind: 'home', label: 'Beranda' }]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pageData, setPageData] = useState<BrowserPageData | null>(null);
  const [searchData, setSearchData] = useState<BrowserSearchData | null>(null);

  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeReqIdRef = useRef(0);

  const activeEntry = history[historyIdx] || { kind: 'home', label: 'Beranda' };
  const canGoBack = historyIdx > 0;
  const canGoForward = historyIdx < history.length - 1;

  const scrollTop = useCallback(() => {
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const executeEntry = useCallback(
    async (entry: HistoryEntry) => {
      const reqId = ++activeReqIdRef.current;
      setErrorMsg(null);
      scrollTop();

      if (entry.kind === 'home') {
        setIsLoading(false);
        setPageData(null);
        setSearchData(null);
        setAddressInput('');
        return;
      }

      setIsLoading(true);
      if (entry.kind === 'search') {
        setPageData(null);
        setAddressInput(entry.query);
        try {
          const res = await authFetch('/api/browser/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: entry.query }),
          });
          const data = await res.json().catch(() => ({}));
          if (reqId !== activeReqIdRef.current) return;
          if (!res.ok) {
            setSearchData(null);
            setErrorMsg(
              data?.error ||
                (isEn ? 'Search failed. Please try again.' : 'Pencarian gagal. Silakan coba lagi.')
            );
            return;
          }
          setSearchData(data as BrowserSearchData);
        } catch {
          if (reqId !== activeReqIdRef.current) return;
          setSearchData(null);
          setErrorMsg(
            isEn
              ? 'Unable to connect to Maria Browser search.'
              : 'Tidak dapat terhubung ke layanan pencarian Browser Maria.'
          );
        } finally {
          if (reqId === activeReqIdRef.current) setIsLoading(false);
        }
        return;
      }

      // entry.kind === 'page'
      setSearchData(null);
      setAddressInput(entry.url);
      try {
        const res = await authFetch('/api/browser/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: entry.url }),
        });
        const data = await res.json().catch(() => ({}));
        if (reqId !== activeReqIdRef.current) return;
        if (!res.ok) {
          setPageData(null);
          setErrorMsg(
            data?.error ||
              (isEn
                ? 'Could not load this web page.'
                : 'Halaman web tidak dapat dibuka di browser bawaan.')
          );
          return;
        }
        const loaded = data as BrowserPageData;
        setPageData(loaded);
        setAddressInput(loaded.finalUrl || entry.url);
      } catch {
        if (reqId !== activeReqIdRef.current) return;
        setPageData(null);
        setErrorMsg(
          isEn
            ? 'Network error while reading page.'
            : 'Terjadi gangguan jaringan saat memuat halaman.'
        );
      } finally {
        if (reqId === activeReqIdRef.current) setIsLoading(false);
      }
    },
    [isEn, scrollTop]
  );

  const pushAndNavigate = useCallback(
    (entry: HistoryEntry) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const next = [...sliced, entry];
        return next.length > 40 ? next.slice(next.length - 40) : next;
      });
      setHistoryIdx((prev) => Math.min(prev + 1, 39));
      void executeEntry(entry);
    },
    [executeEntry, historyIdx]
  );

  const handleOpenUrl = useCallback(
    (rawUrl: string) => {
      const normalized = /^https?:\/\//i.test(rawUrl.trim())
        ? rawUrl.trim()
        : `https://${rawUrl.trim()}`;
      if (!isSafeHttpLink(normalized)) {
        setErrorMsg(
          isEn ? 'Only public http:// or https:// URLs are allowed.' : 'Hanya alamat http:// atau https:// yang diizinkan.'
        );
        return;
      }
      pushAndNavigate({ kind: 'page', url: normalized, label: normalized });
    },
    [isEn, pushAndNavigate]
  );

  const handleSearch = useCallback(
    (query: string) => {
      const clean = query.trim();
      if (!clean) return;
      pushAndNavigate({ kind: 'search', query: clean, label: clean });
    },
    [pushAndNavigate]
  );

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = addressInput.trim();
    if (!raw) return;
    if (looksLikeUrl(raw)) {
      handleOpenUrl(raw);
    } else {
      handleSearch(raw);
    }
    inputRef.current?.blur();
  };

  const handleBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    void executeEntry(history[nextIdx]);
  };

  const handleForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    void executeEntry(history[nextIdx]);
  };

  const handleReload = () => {
    void executeEntry(activeEntry);
  };

  const handleGoHome = () => {
    if (activeEntry.kind === 'home') return;
    pushAndNavigate({ kind: 'home', label: isEn ? 'Home' : 'Beranda' });
  };

  // Seed initial navigation when modal opens with URL or query
  useEffect(() => {
    if (!isOpen) return;
    if (initialUrl && isSafeHttpLink(initialUrl)) {
      const entry: HistoryEntry = { kind: 'page', url: initialUrl, label: initialUrl };
      setHistory([entry]);
      setHistoryIdx(0);
      void executeEntry(entry);
    } else if (initialQuery && initialQuery.trim()) {
      const q = initialQuery.trim();
      const entry: HistoryEntry = { kind: 'search', query: q, label: q };
      setHistory([entry]);
      setHistoryIdx(0);
      void executeEntry(entry);
    }
  }, [isOpen, initialUrl, initialQuery, executeEntry]);

  // Escape key closes browser modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleAskMaria = () => {
    if (pageData) {
      const snippet = pageData.text.slice(0, 4200);
      const prompt = isEn
        ? `Summarize and explain the key points from this page I opened in Maria Browser:\nTitle: ${pageData.title}\nURL: ${pageData.finalUrl}\n\n${snippet}`
        : `Ringkas dan jelaskan poin-poin penting dari halaman yang saya buka di Browser Maria:\nJudul: ${pageData.title}\nURL: ${pageData.finalUrl}\n\n${snippet}`;
      onAskMariaWithContext(prompt, false);
      onClose();
      return;
    }
    if (searchData) {
      const sources = searchData.results
        .slice(0, 6)
        .map((r, i) => `${i + 1}. ${r.title} (${r.url})`)
        .join('\n');
      const prompt = isEn
        ? `Explain more deeply based on my Maria Browser search for "${searchData.query}":\n${sources}`
        : `Jelaskan lebih lengkap berdasarkan pencarian Browser Maria saya tentang "${searchData.query}":\n${sources}`;
      onAskMariaWithContext(prompt, true);
      onClose();
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const quickShortcuts = isEn
    ? [
        { label: 'Wikipedia', sub: 'Encyclopedia', url: 'https://en.wikipedia.org' },
        { label: 'MDN Web Docs', sub: 'Coding & Web', url: 'https://developer.mozilla.org/en-US/' },
        { label: 'Latest AI News', sub: 'Web search', query: 'latest artificial intelligence news' },
        { label: 'Space & Science', sub: 'Web search', query: 'latest space discovery news' },
      ]
    : [
        { label: 'Wikipedia ID', sub: 'Ensiklopedia', url: 'https://id.wikipedia.org' },
        { label: 'MDN Web Docs', sub: 'Panduan Kode', url: 'https://developer.mozilla.org/en-US/' },
        { label: 'Berita Teknologi', sub: 'Cari di web', query: 'berita teknologi terbaru hari ini Indonesia' },
        { label: 'Tips Produktivitas', sub: 'Cari di web', query: 'riset terbaru produktivitas kerja dan belajar' },
      ];

  const externalHref =
    pageData && isSafeHttpLink(pageData.finalUrl) ? pageData.finalUrl : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Maria Built-in Browser' : 'Browser Bawaan Maria'}
      className="fixed inset-0 z-[70] bg-black/55 dark:bg-black/75 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full h-full sm:h-[88vh] sm:max-w-4xl bg-white dark:bg-[#0e0f12] text-slate-900 dark:text-slate-100 sm:border sm:border-slate-200 dark:sm:border-white/[0.08] rounded-none sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Browser Chrome */}
        <div
          className="shrink-0 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#14161c] px-2.5 sm:px-3.5 py-2 space-y-2"
          style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        >
          {/* Row 1: Nav Buttons + Title + Close */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleBack}
                disabled={!canGoBack}
                aria-label={isEn ? 'Back' : 'Kembali'}
                title={isEn ? 'Back' : 'Kembali'}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-[18px] h-[18px]" />
              </button>
              <button
                type="button"
                onClick={handleForward}
                disabled={!canGoForward}
                aria-label={isEn ? 'Forward' : 'Maju'}
                title={isEn ? 'Forward' : 'Maju'}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
              >
                <ArrowRight className="w-[18px] h-[18px]" />
              </button>
              <button
                type="button"
                onClick={handleReload}
                disabled={isLoading}
                aria-label={isEn ? 'Reload' : 'Muat ulang'}
                title={isEn ? 'Reload' : 'Muat ulang'}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                aria-label={isEn ? 'Browser Home' : 'Beranda Browser'}
                title={isEn ? 'Browser Home' : 'Beranda Browser'}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
              >
                <Home className="w-4 h-4" />
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isEn ? 'Maria Browser' : 'Browser Maria'}
              </span>
            </div>

            <div className="flex items-center gap-0.5">
              {externalHref && (
                <a
                  href={externalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={isEn ? 'Open in external browser' : 'Buka di browser luar'}
                  title={isEn ? 'Open in external browser' : 'Buka di browser luar'}
                  className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={isEn ? 'Close Browser' : 'Tutup Browser'}
                title={isEn ? 'Close Browser' : 'Tutup Browser'}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
              >
                <X className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>

          {/* Row 2: Unified Search / Address Bar */}
          <form onSubmit={handleAddressSubmit} className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 px-3 min-h-[44px] sm:min-h-[40px] rounded-xl bg-white dark:bg-[#0e0f12] border border-slate-200 dark:border-white/[0.1] focus-within:border-[var(--maria-accent,#2563eb)] transition-colors">
              {pageData ? (
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <input
                ref={inputRef}
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                inputMode="search"
                enterKeyHint="go"
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  isEn
                    ? 'Search web or enter URL (e.g. wikipedia.org)'
                    : 'Cari di web atau ketik alamat URL (mis. wikipedia.org)'
                }
                aria-label={isEn ? 'Search or URL bar' : 'Bilah pencarian atau alamat URL'}
                className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
              />
              {addressInput && (
                <button
                  type="button"
                  onClick={() => {
                    setAddressInput('');
                    inputRef.current?.focus();
                  }}
                  aria-label={isEn ? 'Clear input' : 'Hapus teks'}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isLoading || !addressInput.trim()}
              className="px-4 min-h-[44px] sm:min-h-[40px] rounded-xl bg-[var(--maria-accent,#2563eb)] text-white text-sm font-medium disabled:opacity-45 shrink-0 cursor-pointer active:scale-[0.98] transition-transform"
            >
              {isEn ? 'Go' : 'Buka'}
            </button>
          </form>
        </div>

        {/* Main Scrollable Browser Viewport */}
        <div
          ref={scrollBodyRef}
          className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-8 py-6"
        >
          {isLoading ? (
            <div className="max-w-2xl mx-auto py-8 space-y-5">
              <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--maria-accent,#2563eb)]" />
                <span>
                  {activeEntry.kind === 'search'
                    ? isEn
                      ? 'Searching the web...'
                      : 'Mencari informasi di web...'
                    : isEn
                    ? 'Loading page content...'
                    : 'Membuka & membaca halaman web...'}
                </span>
              </div>
              <div className="h-7 w-3/4 rounded-lg maria-shimmer" />
              <div className="space-y-2.5">
                <div className="h-4 w-full rounded-md maria-shimmer" />
                <div className="h-4 w-11/12 rounded-md maria-shimmer" />
                <div className="h-4 w-4/5 rounded-md maria-shimmer" />
              </div>
              <div className="space-y-2.5 pt-2">
                <div className="h-4 w-full rounded-md maria-shimmer" />
                <div className="h-4 w-9/12 rounded-md maria-shimmer" />
              </div>
            </div>
          ) : errorMsg ? (
            <div className="max-w-md mx-auto my-12 p-5 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                    {isEn ? 'Unable to open page' : 'Tidak dapat memuat halaman'}
                  </p>
                  <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed break-words">
                    {errorMsg}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleReload}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-white dark:bg-[#1a1c24] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  {isEn ? 'Retry' : 'Coba lagi'}
                </button>
                <button
                  type="button"
                  onClick={handleGoHome}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  {isEn ? 'Back to Home' : 'Ke Beranda'}
                </button>
              </div>
            </div>
          ) : searchData ? (
            <div className="max-w-2xl mx-auto space-y-6 pb-8">
              <div className="space-y-1.5 border-b border-slate-200 dark:border-white/[0.08] pb-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isEn ? 'Search results for' : 'Hasil pencarian untuk'} &ldquo;{searchData.query}&rdquo;
                </p>
                {searchData.summary && (
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                    {searchData.summary}
                  </p>
                )}
              </div>

              {searchData.results.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'No direct web links found for this search.'
                    : 'Belum ada tautan web langsung yang ditemukan untuk kata kunci ini.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-white/[0.08]">
                  {searchData.results.map((item) => (
                    <button
                      key={item.url}
                      type="button"
                      onClick={() => handleOpenUrl(item.url)}
                      className="w-full py-4 text-left group cursor-pointer focus-visible:outline-none"
                    >
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.domain}
                      </div>
                      <div className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[var(--maria-accent,#2563eb)] transition-colors mt-0.5 leading-snug">
                        {item.title}
                      </div>
                      {item.snippet && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                          {item.snippet}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : pageData ? (
            <article className="max-w-2xl mx-auto space-y-5 pb-10">
              <header className="space-y-2 border-b border-slate-200 dark:border-white/[0.08] pb-4">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{pageData.siteName || pageData.domain}</span>
                  {pageData.siteName &&
                    pageData.siteName.toLowerCase() !== pageData.domain.toLowerCase() && (
                      <>
                        <span>·</span>
                        <span className="truncate">{pageData.domain}</span>
                      </>
                    )}
                </div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {pageData.title}
                </h1>
                {pageData.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {pageData.description}
                  </p>
                )}
              </header>

              {pageData.blocks.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'No readable text content was extracted from this page.'
                    : 'Tidak ada teks artikel yang dapat ditampilkan dari halaman ini.'}
                </p>
              ) : (
                <div className="space-y-3.5">
                  {pageData.blocks.map((block, idx) => {
                    if (block.type === 'heading') {
                      return (
                        <h2
                          key={idx}
                          className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 pt-2 leading-snug"
                        >
                          {block.text}
                        </h2>
                      );
                    }
                    if (block.type === 'list') {
                      return (
                        <div
                          key={idx}
                          className="flex gap-2.5 text-[14.5px] leading-relaxed text-slate-800 dark:text-slate-200 pl-1"
                        >
                          <span className="text-slate-400 select-none shrink-0">•</span>
                          <span className="break-words min-w-0">{block.text}</span>
                        </div>
                      );
                    }
                    return (
                      <p
                        key={idx}
                        className="text-[14.5px] leading-[1.7] text-slate-800 dark:text-slate-200 break-words whitespace-pre-wrap"
                      >
                        {block.text}
                      </p>
                    );
                  })}
                </div>
              )}

              {pageData.links.length > 0 && (
                <section className="pt-6 mt-6 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Links on this page' : 'Tautan di halaman ini'}</span>
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {pageData.links.map((link) => (
                      <button
                        key={link.url}
                        type="button"
                        onClick={() => handleOpenUrl(link.url)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-[var(--maria-accent,#2563eb)] cursor-pointer transition-colors"
                      >
                        <span className="truncate font-medium">{link.title}</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </article>
          ) : (
            /* Browser Start Home */
            <div className="max-w-lg mx-auto py-10 sm:py-16 space-y-8">
              <div className="space-y-2 text-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-[#191b22] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-slate-200">
                  <Globe className="w-6 h-6" strokeWidth={1.6} />
                </div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {isEn ? 'Maria Built-in Browser' : 'Browser Bawaan Maria'}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isEn
                    ? 'Search the live web or paste a public URL, then send the page straight to Maria to summarize.'
                    : 'Cari informasi terbaru atau buka alamat situs langsung, lalu kirim isinya ke Maria untuk dirangkum.'}
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-white/[0.08] border-y border-slate-200 dark:border-white/[0.08]">
                {quickShortcuts.map((sc) => (
                  <button
                    key={sc.label}
                    type="button"
                    onClick={() => {
                      if ('url' in sc && sc.url) {
                        handleOpenUrl(sc.url);
                      } else if ('query' in sc && sc.query) {
                        handleSearch(sc.query);
                      }
                    }}
                    className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] px-2 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {sc.label}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                        · {sc.sub}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar when viewing search results or a loaded page */}
        {(pageData || searchData) && !isLoading && (
          <div
            className="shrink-0 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#14161c] px-4 py-3 flex items-center justify-between gap-3"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate min-w-0">
              {pageData ? pageData.title : `${isEn ? 'Search' : 'Pencarian'}: ${searchData?.query}`}
            </p>
            <button
              type="button"
              onClick={handleAskMaria}
              className="inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl bg-[var(--maria-accent,#2563eb)] text-white text-xs sm:text-sm font-medium shrink-0 cursor-pointer active:scale-[0.98] transition-transform"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>
                {pageData
                  ? isEn
                    ? 'Ask Maria to Summarize'
                    : 'Ringkas dengan Maria'
                  : isEn
                  ? 'Discuss with Maria'
                  : 'Tanya Maria'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
