import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import LeafletMapDisplayer, { STREET_ZOOM } from '../html/LeafletMapDisplayer.js';
import locationSnapshotRepository, {
  isOlderLocationSnapshot,
  type LocationSnapshotRepository,
} from '../services/LocationSnapshotRepository.js';
import type { CachedLocationSnapshot } from '../services/OfflineCacheService.js';

/** Street-level zoom: a few blocks around the user's position. */
export const LOCATION_MAP_ZOOM = STREET_ZOOM;

interface UseLocationMapOptions {
  locationSnapshotRepository?: Pick<LocationSnapshotRepository, 'getLatestLocationSnapshot' | 'subscribe'>;
  createDisplayer?: (containerId: string) => LeafletMapDisplayer;
}

const defaultCreateDisplayer = (containerId: string) =>
  new LeafletMapDisplayer(containerId, '', {
    zoom: LOCATION_MAP_ZOOM,
    embedded: true,
  });

/**
 * Shows the latest location snapshot on a small street-level map.
 *
 * Follows the location snapshot repository — the same source as the address
 * shown on the home page — so the marker and the address text never disagree.
 * The map is created lazily, on the first known position, because the
 * container is hidden until then and Leaflet cannot size a hidden container.
 *
 * Snapshots older than the one shown are ignored, whichever path delivers
 * them, so a slow initial read or a late cross-tab broadcast cannot move the
 * marker back. If the saved snapshot cannot be read, `readError` is set and
 * `retry()` reads it again; a live update also clears the error.
 */
export function useLocationMap(containerId: string, options: UseLocationMapOptions = {}) {
  const snapshotRepository = options.locationSnapshotRepository ?? locationSnapshotRepository;
  const createDisplayer = options.createDisplayer ?? defaultCreateDisplayer;

  const hasLocation = ref(false);
  const mapError = ref(false);
  const readError = ref(false);

  let shownSnapshot: CachedLocationSnapshot | null = null;
  let displayer: LeafletMapDisplayer | null = null;
  let unsubscribe: (() => void) | null = null;
  let active = false;

  async function showSnapshot(snapshot: CachedLocationSnapshot | null): Promise<void> {
    if (!active || !snapshot || isOlderLocationSnapshot(shownSnapshot, snapshot)) return;

    shownSnapshot = snapshot;
    hasLocation.value = true;
    readError.value = false;

    if (!displayer) {
      displayer = createDisplayer(containerId);
    }
    displayer.updatePosition(snapshot.latitude, snapshot.longitude);

    if (displayer.isMounted() || mapError.value) return;

    // Let Vue reveal the container before Leaflet measures it.
    await nextTick();
    if (!active || !displayer || displayer.isMounted()) return;

    try {
      displayer.mount();
    } catch (error) {
      // Leaflet failed to start. The address above still works.
      console.error('(useLocationMap) Could not create the location map:', error);
      mapError.value = true;
    }
  }

  async function loadSavedSnapshot(): Promise<void> {
    readError.value = false;

    let snapshot: CachedLocationSnapshot | null;
    try {
      snapshot = await snapshotRepository.getLatestLocationSnapshot();
    } catch (error) {
      console.error('(useLocationMap) Error loading the latest location snapshot:', error);
      // A live update may have arrived meanwhile; then there is nothing to report.
      if (active && !hasLocation.value) {
        readError.value = true;
      }
      return;
    }

    await showSnapshot(snapshot);
  }

  /** Read the saved snapshot again after a failed read. */
  function retry(): Promise<void> {
    return loadSavedSnapshot();
  }

  onMounted(async () => {
    active = true;
    unsubscribe = snapshotRepository.subscribe((snapshot) => {
      void showSnapshot(snapshot);
    });

    await loadSavedSnapshot();
  });

  onUnmounted(() => {
    active = false;
    unsubscribe?.();
    unsubscribe = null;
    displayer?.destroy();
    displayer = null;
  });

  return { hasLocation, mapError, readError, retry };
}
