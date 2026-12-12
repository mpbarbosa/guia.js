import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import MapLibreDisplayer, { OSM_RASTER_STYLE, STREET_ZOOM } from '../html/MapLibreDisplayer.js';
import locationSnapshotRepository, {
  type LocationSnapshotRepository,
} from '../services/LocationSnapshotRepository.js';
import type { CachedLocationSnapshot } from '../services/OfflineCacheService.js';

/** Street-level zoom: a few blocks around the user's position. */
export const LOCATION_MAP_ZOOM = STREET_ZOOM;

interface UseLocationMapOptions {
  locationSnapshotRepository?: Pick<LocationSnapshotRepository, 'getLatestLocationSnapshot' | 'subscribe'>;
  createDisplayer?: (containerId: string) => MapLibreDisplayer;
}

const defaultCreateDisplayer = (containerId: string) =>
  new MapLibreDisplayer(containerId, '', {
    style: OSM_RASTER_STYLE,
    zoom: LOCATION_MAP_ZOOM,
    cooperativeGestures: true,
  });

/**
 * Shows the latest location snapshot on a small street-level map.
 *
 * Follows the location snapshot repository — the same source as the address
 * shown on the home page — so the marker and the address text never disagree.
 * The map is created lazily, on the first known position, because the
 * container is hidden until then and MapLibre cannot size a hidden canvas.
 */
export function useLocationMap(containerId: string, options: UseLocationMapOptions = {}) {
  const snapshotRepository = options.locationSnapshotRepository ?? locationSnapshotRepository;
  const createDisplayer = options.createDisplayer ?? defaultCreateDisplayer;

  const hasLocation = ref(false);
  const mapError = ref(false);

  let displayer: MapLibreDisplayer | null = null;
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

    // Let Vue reveal the container before MapLibre measures it.
    await nextTick();
    if (!active || !displayer || displayer.isMounted()) return;

    try {
      displayer.mount();
    } catch (error) {
      // No WebGL, blocked tiles, etc. The address above still works.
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
