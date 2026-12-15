import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type { CachedAddressSummary, CachedLocationSnapshot } from '../services/OfflineCacheService.js';
import locationSnapshotRepository from '../services/LocationSnapshotRepository.js';
import timerManager from '../utils/TimerManager.js';
import { LOGRADOURO_BLINK_MS, shouldBlinkLogradouro } from '../utils/logradouroBlink.js';

let blinkInstances = 0;

/**
 * Reactive highlight-cards data sourced from the location snapshot repository —
 * the SAME live source as useLocationSnapshot / LocationSnapshotCard.
 *
 * Previously sourced from AddressCache, but the live reverse-geocoding pipeline
 * no longer feeds AddressCache after the Vue migration, so the cards drifted
 * stale while the "último registro salvo" line stayed current. Sharing the
 * snapshot repository keeps the hero, the highlight cards and the snapshot line
 * consistent (single source of truth).
 */
function normalizeDisplayField(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toUpperCase() : null;
}

export function useHighlightCards() {
  const snapshot = ref<CachedLocationSnapshot | null>(null);
  let unsubscribe: (() => void) | null = null;

  const address = computed<CachedAddressSummary | null>(() => snapshot.value?.address ?? null);

  const normalizedBairro = computed(() => normalizeDisplayField(address.value?.bairro));
  const normalizedDistrito = computed(() => normalizeDisplayField(address.value?.distrito));

  const municipio = computed(() => normalizeDisplayField(address.value?.municipio) ?? '—');
  const bairroLabel = computed(() =>
    normalizedBairro.value !== null ? 'Bairro' : normalizedDistrito.value !== null ? 'Distrito' : 'Bairro'
  );
  const bairro = computed(() => normalizedBairro.value ?? normalizedDistrito.value ?? '—');
  const logradouro = computed(() => normalizeDisplayField(address.value?.logradouro) ?? '—');
  const regiaoMetropolitana = computed(() => address.value?.regiaoMetropolitana?.trim() || null);
  /**
   * Reference place (POI) the position resolved to, e.g. a shop or restaurant.
   * Null when there is none — the fourth card is only shown when this is set.
   * Never used as the logradouro.
   */
  const referencePlace = computed(() => normalizeDisplayField(address.value?.referencePlaceName));

  // ── Logradouro blink (card 3) ────────────────────────────────────────────
  const logradouroBlinking = ref(false);
  const blinkTimerId = `logradouro-blink-${++blinkInstances}`;
  let shownLogradouro: string | null = null;

  watch([address, logradouro], async ([addr, current]) => {
    if (!addr) return; // "—" while waiting for the first address is no baseline
    const blink = shouldBlinkLogradouro(shownLogradouro, current);
    shownLogradouro = current;
    if (!blink) return;

    // Restart the animation if a blink is already running.
    timerManager.clearTimer(blinkTimerId);
    logradouroBlinking.value = false;
    await nextTick();
    logradouroBlinking.value = true;
    timerManager.setTimeout(() => {
      logradouroBlinking.value = false;
    }, LOGRADOURO_BLINK_MS, blinkTimerId);
  });

  async function loadSnapshot(): Promise<void> {
    snapshot.value = await locationSnapshotRepository.getLatestLocationSnapshot();
  }

  onMounted(() => {
    void loadSnapshot();
    unsubscribe = locationSnapshotRepository.subscribe((nextSnapshot) => {
      snapshot.value = nextSnapshot;
    });
  });

  onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
    timerManager.clearTimer(blinkTimerId);
  });

  return {
    municipio,
    bairro,
    bairroLabel,
    logradouro,
    logradouroBlinking,
    regiaoMetropolitana,
    referencePlace,
  };
}
