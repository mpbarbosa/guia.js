import { ref, onMounted, onUnmounted } from 'vue';
import AddressCache from '../data/AddressCache.js';
import timerManager from '../utils/TimerManager.js';

export interface NavigationHistoryItem {
  title: string;
  desc: string;
  time: string;
  icon: string;
  timestamp: number;
}

interface HistoryAddress {
  logradouro?: string | null;
  bairro?: string | null;
  municipio?: string | null;
}

/** Shape AddressCache really notifies with: `{ type: 'addressUpdated', address }`. */
interface AddressCacheEvent {
  type?: string;
  address?: HistoryAddress | null;
  /** Legacy shape, kept for tolerance. */
  currentAddress?: HistoryAddress | null;
}

const MAX_HISTORY = 20;
const CLOCK_TIMER_ID = 'navigation-history-clock';
const CLOCK_SLOW_MS = 30_000;
const CLOCK_FAST_MS = 1_000;

function formatTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Agora';
  if (diffMins < 60) return `${diffMins}min atrás`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h atrás`;
  return 'Ontem';
}

/** Formats a duration in ms as HH:MM:SS (hours may exceed 99). */
function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

// ── Module-level store ─────────────────────────────────────────────────────
// The history lives for the whole page session and is recorded even while
// the History view is closed. Tracking runs on Home, so a store scoped to the
// History view's lifetime never saw an address. Same behaviour as the Android
// port (ondeestou `NavigationHistory`, recorded from MainActivity).
const history = ref<NavigationHistoryItem[]>([]);
const showDurations = ref(false);
const now = ref(Date.now());
let recording = false;
let mountedViews = 0;

function recordAddress(addr: HistoryAddress | null | undefined): void {
  if (!addr?.municipio) return;

  const title = addr.logradouro || addr.municipio;
  const desc = [addr.bairro, addr.municipio].filter(Boolean).join(', ');

  const last = history.value[0];
  if (last && last.title === title) return;

  const entry: NavigationHistoryItem = {
    title,
    desc,
    time: 'Agora',
    icon: addr.logradouro ? 'bi-map-fill' : 'bi-geo-alt-fill',
    timestamp: Date.now(),
  };

  history.value = [entry, ...history.value].slice(0, MAX_HISTORY);
}

const addressObserver = {
  update(event: AddressCacheEvent | null | undefined) {
    recordAddress(event?.address ?? event?.currentAddress ?? null);
  },
};

/**
 * Starts recording visited places for the rest of the page session.
 * Idempotent; called from main.ts at startup and by the composable.
 */
export function startNavigationHistoryRecording(): void {
  if (recording) return;
  const cache = AddressCache.getInstance();
  cache.subscribe(addressObserver as Parameters<ReturnType<typeof AddressCache.getInstance>['subscribe']>[0]);
  recording = true;
  recordAddress(cache.currentAddress as HistoryAddress | null);
}

function restartClock(): void {
  timerManager.clearTimer(CLOCK_TIMER_ID);
  if (mountedViews === 0) return;
  now.value = Date.now();
  timerManager.setInterval(
    () => { now.value = Date.now(); },
    showDurations.value ? CLOCK_FAST_MS : CLOCK_SLOW_MS,
    CLOCK_TIMER_ID,
  );
}

/** Shows or hides each visit's duration ("Tempo de Rastreamento"). In memory only. */
function setShowDurations(value: boolean): void {
  showDurations.value = value;
  restartClock();
}

/**
 * Duration of the visit at `index`: until the next (newer) visit started,
 * or until now for the most recent one.
 */
function durationOf(index: number): string {
  void now.value; // re-render on each clock tick
  const item = history.value[index];
  if (!item) return formatDuration(0);
  const end = index === 0 ? Date.now() : history.value[index - 1].timestamp;
  return formatDuration(end - item.timestamp);
}

/** Test helper: empties the store and forgets the subscription. */
export function __resetNavigationHistoryForTests(): void {
  timerManager.clearTimer(CLOCK_TIMER_ID);
  history.value = [];
  showDurations.value = false;
  recording = false;
  mountedViews = 0;
}

export function useNavigationHistory() {
  startNavigationHistoryRecording();

  onMounted(() => {
    mountedViews += 1;
    restartClock();
  });

  onUnmounted(() => {
    mountedViews = Math.max(0, mountedViews - 1);
    restartClock();
  });

  return {
    history,
    showDurations,
    setShowDurations,
    durationOf,
    now,
    formatTime: (timestamp: number) => {
      void now.value; // re-render on each clock tick
      return formatTime(timestamp);
    },
    formatDuration,
  };
}
