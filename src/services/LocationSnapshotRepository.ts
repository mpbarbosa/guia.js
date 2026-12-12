import {
  getLatestLocationSnapshot as loadLatestLocationSnapshot,
  type CachedLocationSnapshot,
} from './OfflineCacheService.js';
import {
  subscribeToLocationSnapshotUpdates,
  type LocationSnapshotListener,
} from './LocationSnapshotEvents.js';

export interface LocationSnapshotRepository {
  getLatestLocationSnapshot(): Promise<CachedLocationSnapshot | null>;
  subscribe(listener: LocationSnapshotListener): () => void;
}

/**
 * Whether `candidate` is older than the snapshot already shown and should be
 * ignored. Updates can arrive out of order — the initial IndexedDB read can
 * resolve after a live update, and other tabs broadcast over a
 * BroadcastChannel — so consumers keep the newest snapshot by timestamp.
 */
export function isOlderLocationSnapshot(
  current: CachedLocationSnapshot | null,
  candidate: CachedLocationSnapshot | null
): boolean {
  if (!current) return false;
  if (!candidate) return true;
  return candidate.timestamp < current.timestamp;
}

const locationSnapshotRepository: LocationSnapshotRepository = {
  getLatestLocationSnapshot() {
    return loadLatestLocationSnapshot();
  },

  subscribe(listener: LocationSnapshotListener) {
    return subscribeToLocationSnapshotUpdates(listener);
  },
};

export default locationSnapshotRepository;

