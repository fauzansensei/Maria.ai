import React from 'react';

export async function reloadFreshShell(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {}
  try {
    await fetch(window.location.pathname || '/', { cache: 'reload' });
  } catch {}
  window.location.reload();
}

/**
 * Resilient React.lazy wrapper that retries transient dynamic import failures
 * (such as flaky mobile connections or dev-server restarts) and performs a
 * guarded cache-revalidating reload if a stale chunk hash fails after deployment.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries: number = 2
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
        }
      }
    }

    if (typeof window !== 'undefined') {
      try {
        const key = 'maria_chunk_reload_at';
        const lastReload = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - lastReload > 12000) {
          sessionStorage.setItem(key, String(Date.now()));
          await reloadFreshShell();
          return new Promise<{ default: T }>(() => {});
        }
      } catch {}
    }

    throw lastError;
  });
}
