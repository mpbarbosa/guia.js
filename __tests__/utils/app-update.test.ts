/**
 * @jest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import {
  MIN_CHECK_GAP_MS,
  PRELOAD_RELOAD_GUARD_MS,
  RELOAD_DELAY_MS,
  UPDATE_CHECK_INTERVAL_MS,
  listenForStaleChunks,
  registerServiceWorker,
  resetAppUpdateStateForTests,
} from '../../src/utils/app-update.js';

class FakeRegistration extends EventTarget {
  waiting: { postMessage: jest.Mock } | null = null;
  installing: (EventTarget & { state: string; postMessage: jest.Mock }) | null = null;
  update = jest.fn(() => Promise.resolve(this));
}

class FakeContainer extends EventTarget {
  controller: object | null;
  registration = new FakeRegistration();
  register = jest.fn(() => Promise.resolve(this.registration));
  getRegistrations = jest.fn(() => Promise.resolve([] as unknown[]));
  constructor(controlled: boolean) {
    super();
    this.controller = controlled ? {} : null;
  }
}

let clock = 1_000_000;
const now = () => clock;
let reload: jest.Mock;
let container: FakeContainer;

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

function install(controlled = true) {
  container = new FakeContainer(controlled);
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });
}

async function start(controlled = true) {
  install(controlled);
  const registration = await registerServiceWorker({ version: '9.9.9', reload, now });
  return registration as unknown as FakeRegistration;
}

beforeEach(() => {
  jest.useFakeTimers();
  clock = 1_000_000;
  reload = jest.fn();
  sessionStorage.clear();
  document.body.innerHTML = '';
  setVisibility('visible');
  (globalThis as { fetch?: unknown }).fetch = jest.fn(() => Promise.resolve({ ok: true }));
});

afterEach(() => {
  resetAppUpdateStateForTests();
  jest.useRealTimers();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe('registerServiceWorker', () => {
  test('registers the versioned worker with the HTTP cache bypassed', async () => {
    await start();
    const [url, opts] = container.register.mock.calls[0] as [URL, RegistrationOptions];
    expect(url.pathname).toMatch(/\/service-worker\.js$/);
    expect(url.searchParams.get('v')).toBe('9.9.9');
    expect(opts).toEqual({ updateViaCache: 'none' });
  });

  test('skips registration when the worker file is missing (dev server)', async () => {
    (globalThis as { fetch?: unknown }).fetch = jest.fn(() => Promise.resolve({ ok: false }));
    expect(await start()).toBeNull();
    expect(container.register).not.toHaveBeenCalled();
  });

  test('a new worker taking over a controlled page reloads it after a notice', async () => {
    await start(true);
    container.dispatchEvent(new Event('controllerchange'));

    expect(document.querySelector('.toast')?.textContent).toContain('Nova versão disponível');
    expect(reload).not.toHaveBeenCalled();
    jest.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('a hidden tab reloads at once', async () => {
    await start(true);
    setVisibility('hidden');
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('the first worker claiming an uncontrolled page does not reload, a later one does', async () => {
    await start(false);
    container.dispatchEvent(new Event('controllerchange'));
    jest.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).not.toHaveBeenCalled();

    container.dispatchEvent(new Event('controllerchange'));
    jest.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('repeated controller changes reload only once', async () => {
    await start(true);
    container.dispatchEvent(new Event('controllerchange'));
    container.dispatchEvent(new Event('controllerchange'));
    jest.advanceTimersByTime(RELOAD_DELAY_MS * 2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('a hidden tab reloads only once too', async () => {
    await start(true);
    setVisibility('hidden');
    container.dispatchEvent(new Event('controllerchange'));
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('a worker left waiting is told to activate', async () => {
    install(true);
    const waiting = { postMessage: jest.fn() };
    container.registration.waiting = waiting;
    await registerServiceWorker({ version: '9.9.9', reload, now });
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  test('checks for a new worker periodically while the tab stays open', async () => {
    const registration = await start();
    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    expect(registration.update).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  test('checks when the tab becomes visible, throttled to one check a minute', async () => {
    const registration = await start();
    clock += MIN_CHECK_GAP_MS;
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);

    setVisibility('hidden');
    clock += MIN_CHECK_GAP_MS;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  test('checks when coming back online and on back/forward-cache restores', async () => {
    const registration = await start();
    clock += MIN_CHECK_GAP_MS;
    window.dispatchEvent(new Event('online'));
    expect(registration.update).toHaveBeenCalledTimes(1);

    clock += MIN_CHECK_GAP_MS;
    const pageshow = new Event('pageshow') as Event & { persisted: boolean };
    Object.defineProperty(pageshow, 'persisted', { value: true });
    window.dispatchEvent(pageshow);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  test('a failed update check is swallowed', async () => {
    const registration = await start();
    registration.update.mockImplementation(() => Promise.reject(new Error('offline')));
    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    await Promise.resolve();
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});

describe('listenForStaleChunks', () => {
  function preloadError() {
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    return event;
  }

  test('reloads when a lazy chunk from the previous deploy cannot load', () => {
    listenForStaleChunks({ reload, now });
    const event = preloadError();
    expect(event.defaultPrevented).toBe(true);
    jest.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('does not reload again within the guard window, so a broken chunk cannot loop', () => {
    listenForStaleChunks({ reload, now });
    sessionStorage.setItem('guia:preload-error-reload-at', String(clock - 1000));
    const event = preloadError();
    expect(event.defaultPrevented).toBe(false);
    jest.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).not.toHaveBeenCalled();

    clock += PRELOAD_RELOAD_GUARD_MS;
    preloadError();
    jest.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
