import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import LeafletMapDisplayer, { STREET_ZOOM } from '../html/LeafletMapDisplayer.js';
import locationSnapshotRepository, {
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
 */
export function useLocationMap(containerId: string, options: UseLocationMapOptions = {}) {
  const snapshotRepository = options.locationSnapshotRepository ?? locationSnapshotRepository;
  const createDisplayer = options.createDisplayer ?? defaultCreateDisplayer;

  const hasLocation = ref(false);
  const mapError = ref(false);

  let displayer: LeafletMapDisplayer | null = null;
  let unsubscribe: (() => void) | null = null;
  let active = false;

  async function showSnapshot(snapshot: CachedLocationSnapshot | null): Promise<void> {
    if (!active || !snapshot) return;

    hasLocation.value = true;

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

  onMounted(async () => {
    active = true;
    unsubscribe = snapshotRepository.subscribe((snapshot) => {
      void showSnapshot(snapshot);
    });

    try {
      const snapshot = await snapshotRepository.getLatestLocationSnapshot();
      // A live update may have arrived while the stored snapshot was loading.
      if (!hasLocation.value) {
        await showSnapshot(snapshot);
      }
    } catch (error) {
      console.error('(useLocationMap) Error loading the latest location snapshot:', error);
    }
  });

  onUnmounted(() => {
    active = false;
    unsubscribe?.();
    unsubscribe = null;
    displayer?.destroy();
    displayer = null;
  });

  return { hasLocation, mapError };
}
