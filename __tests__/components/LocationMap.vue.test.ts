/**
 * @jest-environment jsdom
 */
import { jest } from '@jest/globals';
import { nextTick } from 'vue';
import type { CachedLocationSnapshot } from '../../src/services/OfflineCacheService';

type Listener = (snapshot: CachedLocationSnapshot | null) => void;

const mockMarker = { setLngLat: jest.fn().mockReturnThis(), addTo: jest.fn().mockReturnThis(), remove: jest.fn() };
const mockMap = {
  setCenter: jest.fn(),
  resize: jest.fn(),
  addControl: jest.fn(),
  remove: jest.fn(),
  on: jest.fn((event: string, cb: () => void) => { if (event === 'load') cb(); }),
};
const MapCtor = jest.fn(() => mockMap);

let mount: typeof import('@vue/test-utils')['mount'];
let LocationMap: typeof import('../../src/components/LocationMap.vue')['default'];
let repository: typeof import('../../src/services/LocationSnapshotRepository')['default'];

const snapshot: CachedLocationSnapshot = {
  latitude: -23.55052,
  longitude: -46.633308,
  timestamp: 1717196400000,
  address: { displayText: 'Rua Exemplo, Centro, Cidade, UF', municipio: 'Cidade', siglaUF: 'UF' },
} as CachedLocationSnapshot;

beforeAll(async () => {
  const mapLibreMock = {
    Map: MapCtor,
    Marker: jest.fn(() => mockMarker),
    NavigationControl: jest.fn(),
  };
  await jest.unstable_mockModule('maplibre-gl', () => ({ __esModule: true, default: mapLibreMock, ...mapLibreMock }));

  mount = (await import('@vue/test-utils')).mount;
  LocationMap = (await import('../../src/components/LocationMap.vue')).default;
  repository = (await import('../../src/services/LocationSnapshotRepository')).default;
});

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await Promise.resolve();
    await nextTick();
  }
}

describe('LocationMap.vue', () => {
  let listener: Listener | null;

  beforeEach(() => {
    listener = null;
    MapCtor.mockClear();
    mockMap.setCenter.mockClear();
    mockMap.remove.mockClear();
    jest.spyOn(repository, 'subscribe').mockImplementation((l: Listener) => {
      listener = l;
      return jest.fn();
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('waits for a location before creating the map', async () => {
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(null);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    expect(wrapper.text()).toContain('Aguardando localização...');
    expect(wrapper.get('[data-testid="home-location-map"]').isVisible()).toBe(false);
    expect(MapCtor).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('creates a street-level OSM map centred on the stored snapshot', async () => {
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    expect(MapCtor).toHaveBeenCalledTimes(1);
    const mapOptions = (MapCtor.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(mapOptions.container).toBe('home-location-map');
    expect(mapOptions.center).toEqual([snapshot.longitude, snapshot.latitude]);
    expect(mapOptions.zoom).toBe(16);
    expect(mapOptions.cooperativeGestures).toBe(true);
    expect(JSON.stringify(mapOptions.style)).toContain('tile.openstreetmap.org');
    expect(wrapper.get('[data-testid="home-location-map"]').isVisible()).toBe(true);

    wrapper.unmount();
  });

  it('recentres on new snapshots without creating a second map, and removes it on unmount', async () => {
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    listener?.({ ...snapshot, latitude: -22.9, longitude: -43.2 });
    await flush();

    expect(MapCtor).toHaveBeenCalledTimes(1);
    expect(mockMap.setCenter).toHaveBeenLastCalledWith([-43.2, -22.9]);

    wrapper.unmount();
    expect(mockMap.remove).toHaveBeenCalledTimes(1);
  });

  it('falls back to a link when the map cannot be created', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    MapCtor.mockImplementationOnce(() => { throw new Error('WebGL unavailable'); });
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    expect(wrapper.text()).toContain('Mapa indisponível');
    expect(wrapper.get('a[href="#/map"]').exists()).toBe(true);

    wrapper.unmount();
  });
});
