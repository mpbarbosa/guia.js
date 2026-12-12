import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { CachedLocationSnapshot } from '../services/OfflineCacheService.js';
import locationSnapshotRepository, {
  isOlderLocationSnapshot,
} from '../services/LocationSnapshotRepository.js';

const WAITING_LABEL = 'Aguardando localização...';
const SNAPSHOT_SUFFIX = ' (último registro salvo)';

function formatCoordinates(snapshot: CachedLocationSnapshot | null): string {
  if (!snapshot) {
    return WAITING_LABEL;
  }

  return `${snapshot.latitude.toFixed(6)}, ${snapshot.longitude.toFixed(6)}${SNAPSHOT_SUFFIX}`;
}

function formatAddress(snapshot: CachedLocationSnapshot | null): string {
  const address = snapshot?.address?.displayText?.trim();
  if (!address) {
    return WAITING_LABEL;
  }

  return `${address}${SNAPSHOT_SUFFIX}`;
}

function formatSidraLabel(snapshot: CachedLocationSnapshot | null): string {
  const municipio = snapshot?.address?.municipio?.trim();
  if (!municipio) {
    return WAITING_LABEL;
  }

  const siglaUF = snapshot?.address?.siglaUF?.trim();
  return siglaUF ? `${municipio} — ${siglaUF}` : municipio;
}

export function useLocationSnapshot() {
  const snapshot = ref<CachedLocationSnapshot | null>(null);
  let unsubscribe: (() => void) | null = null;

  // Keep the newest snapshot: the initial read can resolve after a live
  // update, and cross-tab broadcasts can arrive out of order. The home map
  // (useLocationMap) applies the same rule, so address and marker agree.
  function applySnapshot(nextSnapshot: CachedLocationSnapshot | null): void {
    if (isOlderLocationSnapshot(snapshot.value, nextSnapshot)) {
      return;
    }
    snapshot.value = nextSnapshot;
  }

  async function loadSnapshot(): Promise<void> {
    try {
      applySnapshot(await locationSnapshotRepository.getLatestLocationSnapshot());
    } catch (error) {
      console.error('(useLocationSnapshot) Error loading the latest location snapshot:', error);
    }
  }

  onMounted(() => {
    unsubscribe = locationSnapshotRepository.subscribe(applySnapshot);
    void loadSnapshot();
  });

  onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  const enderecoPadronizado = computed(() => formatAddress(snapshot.value));
  const coordinates = computed(() => formatCoordinates(snapshot.value));
  const sidraLabel = computed(() => formatSidraLabel(snapshot.value));

  return {
    enderecoPadronizado,
    coordinates,
    sidraLabel,
  };
}

