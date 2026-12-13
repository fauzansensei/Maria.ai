import type { MouseEvent } from 'react';

export type LegalDocPath = '/privacy.html' | '/terms.html' | '/help.html' | '/cookies.html';

export const CANONICAL_WEB_ORIGIN = 'https://maria-ai-tau.vercel.app';

export const EXTERNAL_BROWSER_PATHS = [
  '/privacy.html',
  '/privacy',
  '/kebijakan-privasi',
  '/terms.html',
  '/terms',
  '/ketentuan-layanan',
  '/tos',
  '/help.html',
  '/help',
  '/bantuan',
  '/faq',
  '/cookies.html',
  '/cookies',
  '/kebijakan-cookies',
] as const;

export function isEmbeddedAppShell(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') return true;
  if (host === 'localhost' && Boolean((window as any).Capacitor || (window as any).AndroidBridge)) {
    return true;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /\bwv\b/i.test(ua);
}

export function isAndroidHostDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function getExternalLegalDocUrl(docPath: LegalDocPath): string {
  if (typeof window === 'undefined') {
    return `${CANONICAL_WEB_ORIGIN}${docPath}`;
  }
  const origin =
    isEmbeddedAppShell() || window.location.protocol !== 'https:'
      ? CANONICAL_WEB_ORIGIN
      : window.location.origin;
  return `${origin}${docPath}?open_in_browser=1`;
}

/**
 * Ensures legal/help HTML links open in the external browser rather than inside the Maria Android app/WebView.
 * Never calls window.open; normal browser links preserve standard target="_blank" behavior.
 */
export function handleExternalLegalDocClick(
  event: MouseEvent<HTMLAnchorElement>,
  docPath: LegalDocPath
): void {
  if (typeof window === 'undefined') return;
  const fullUrl = getExternalLegalDocUrl(docPath);

  const capBrowser = (window as any).Capacitor?.Plugins?.Browser;
  if (capBrowser && typeof capBrowser.open === 'function') {
    event.preventDefault();
    Promise.resolve(capBrowser.open({ url: fullUrl })).catch(() => {
      window.location.assign(fullUrl);
    });
    return;
  }

  const androidBridge = (window as any).AndroidBridge || (window as any).MariaAndroid;
  if (androidBridge && typeof androidBridge.openExternalUrl === 'function') {
    event.preventDefault();
    try {
      androidBridge.openExternalUrl(fullUrl);
      return;
    } catch {
      // Fall through to intent handoff
    }
  }

  // Inside an Android WebView, dispatch an explicit Chrome/browser intent so the app does not trap the URL
  if (isEmbeddedAppShell() && isAndroidHostDevice()) {
    event.preventDefault();
    try {
      const parsed = new URL(fullUrl);
      const intentUrl = `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${parsed.protocol.replace(':', '')};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(fullUrl)};end`;
      window.location.assign(intentUrl);
    } catch {
      window.location.assign(fullUrl);
    }
  }
}
