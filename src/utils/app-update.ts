/**
 * Service worker registration and forced app updates.
 *
 * After a deploy the browser must run the new version without the user doing
 * anything. Every deploy changes `CACHE_NAME` in public/service-worker.js
 * (bump-sw-cache workflow), so a byte-different worker is the signal:
 *
 * 1. The worker installs, calls `skipWaiting()` and `clients.claim()`.
 * 2. The page sees `controllerchange` and reloads, so the new index.html and
 *    its new hashed bundles are loaded.
 *
 * Browsers only look for a new worker on full navigations, and this is a
 * hash-routed SPA that people leave open, so the page also asks for an update
 * check when it becomes visible again, comes back online or is restored from
 * the back/forward cache, and every {@link UPDATE_CHECK_INTERVAL_MS}.
 *
 * A tab still running the old bundle can also fail to load a lazy chunk the
 * deploy removed; Vite reports that as `vite:preloadError`, which reloads too.
 *
 * @module utils/app-update
 */

import timerManager from './TimerManager.js';
import { showInfo } from './toast.js';

/** How often an open tab asks the server for a new service worker. */
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
/** Event-driven checks closer together than this are skipped. */
export const MIN_CHECK_GAP_MS = 60 * 1000;
/** Visible tabs show a short notice before reloading. */
export const RELOAD_DELAY_MS = 1500;
/** A second chunk-load failure within this window does not reload again. */
export const PRELOAD_RELOAD_GUARD_MS = 30 * 1000;

const PRELOAD_RELOAD_KEY = 'guia:preload-error-reload-at';
const CHECK_TIMER_ID = 'app-update-check';
const RELOAD_TIMER_ID = 'app-update-reload';

export interface AppUpdateOptions {
  /** Version appended to the worker URL so each release registers its own script. */
  version: string;
  /** Replaceable for tests; defaults to `window.location.reload()`. */
  reload?: () => void;
  /** Replaceable for tests; defaults to `Date.now()`. */
  now?: () => number;
}

let reloading = false;
/** Removes every listener this module added (tests only). */
let listeners = new AbortController();

/** Reload into the new version: at once if hidden, after a notice if visible. */
function reloadForUpdate(reload: () => void): void {
  if (reloading) return;
  reloading = true;
  if (document.visibilityState === 'hidden') {
    reload();
    return;
  }
  showInfo('Nova versão disponível. Atualizando…', { duration: RELOAD_DELAY_MS });
  timerManager.setTimeout(reload, RELOAD_DELAY_MS, RELOAD_TIMER_ID);
}

/**
 * Reload when a lazy chunk from the previous deploy is gone. Guarded through
 * sessionStorage so a chunk that is really broken cannot cause a reload loop.
 */
export function listenForStaleChunks(options: Pick<AppUpdateOptions, 'reload' | 'now'> = {}): void {
  const reload = options.reload ?? (() => window.location.reload());
  const now = options.now ?? Date.now;
  window.addEventListener('vite:preloadError', (event) => {
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY)) || 0;
    } catch { /* storage unavailable */ }
    if (now() - last < PRELOAD_RELOAD_GUARD_MS) return;
    try {
      sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now()));
    } catch { /* storage unavailable */ }
    event.preventDefault();
    reloadForUpdate(reload);
  }, { signal: listeners.signal });
}

/** Remove workers registered from another script (e.g. an old root-scope sw.js). */
async function unregisterStaleWorkers(container: ServiceWorkerContainer): Promise<void> {
  try {
    for (const reg of await container.getRegistrations()) {
      const scriptURL = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
      if (scriptURL && !new URL(scriptURL).pathname.endsWith('/service-worker.js')) {
        await reg.unregister();
      }
    }
  } catch { /* ignore cleanup errors */ }
}

/**
 * Register public/service-worker.js and keep the page on the newest deploy.
 * Resolves to the registration, or null when there is no worker to register
 * (unsupported browser, or a dev server without the file).
 */
export async function registerServiceWorker(options: AppUpdateOptions): Promise<ServiceWorkerRegistration | null> {
  const reload = options.reload ?? (() => window.location.reload());
  const now = options.now ?? Date.now;

  listenForStaleChunks({ reload, now });

  if (!('serviceWorker' in navigator)) return null;
  const container = navigator.serviceWorker;

  // The first worker to claim a page that had none is not an update.
  let controlled = Boolean(container.controller);
  container.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    reloadForUpdate(reload);
  }, { signal: listeners.signal });

  await unregisterStaleWorkers(container);

  const url = new URL('./service-worker.js', window.location.href);
  url.searchParams.set('v', options.version);

  let registration: ServiceWorkerRegistration;
  try {
    const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!head.ok) return null; // dev server without the worker
    registration = await container.register(url, { updateViaCache: 'none' });
  } catch {
    return null;
  }

  // The worker skips waiting on install; this covers one left waiting anyway.
  const activate = (worker: ServiceWorker | null): void => {
    worker?.postMessage({ type: 'SKIP_WAITING' });
  };
  activate(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container.controller) activate(worker);
    });
  });

  let lastCheck = now();
  const checkForUpdate = (force = false): void => {
    if (!force && now() - lastCheck < MIN_CHECK_GAP_MS) return;
    lastCheck = now();
    registration.update().catch(() => { /* offline or server error: try later */ });
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  }, { signal: listeners.signal });
  window.addEventListener('online', () => checkForUpdate(), { signal: listeners.signal });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) checkForUpdate();
  }, { signal: listeners.signal });
  timerManager.setInterval(() => checkForUpdate(true), UPDATE_CHECK_INTERVAL_MS, CHECK_TIMER_ID);

  return registration;
}

/** Test helper: drop listeners, timers and the in-progress reload flag. */
export function resetAppUpdateStateForTests(): void {
  listeners.abort();
  listeners = new AbortController();
  reloading = false;
  timerManager.clearTimer(CHECK_TIMER_ID);
  timerManager.clearTimer(RELOAD_TIMER_ID);
}
