/**
 * @jest-environment jsdom
 */
import { jest } from '@jest/globals';
import { nextTick } from 'vue';
import type { CachedLocationSnapshot } from '../../src/services/OfflineCacheService';

type Listener = (snapshot: CachedLocationSnapshot | null) => void;

const mockMarker = { setLatLng: jest.fn().mockReturnThis(), addTo: jest.fn().mockReturnThis() };
const mockMap: Record<string, jest.Mock> = {
  setView: jest.fn(() => mockMap),
  panTo: jest.fn(),
  invalidateSize: jest.fn(),
  remove: jest.fn(),
  on: jest.fn(),
};
const MapCtor = jest.fn((..._args: unknown[]) => mockMap);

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
  const leafletMock = {
    map: MapCtor,
    tileLayer: jest.fn(() => ({ addTo: jest.fn() })),
    marker: jest.fn(() => mockMarker),
    divIcon: jest.fn(() => ({})),
    control: { zoom: jest.fn(() => ({ addTo: jest.fn() })) },
    Browser: { mobile: false },
  };
  await jest.unstable_mockModule('leaflet', () => ({ __esModule: true, default: leafletMock, ...leafletMock }));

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
    mockMap.setView.mockClear();
    mockMap.panTo.mockClear();
    mockMap.remove.mockClear();
    mockMarker.setLatLng.mockClear();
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

  it('creates a street-level map centred on the stored snapshot', async () => {
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    expect(MapCtor).toHaveBeenCalledTimes(1);
    const [containerId, mapOptions] = MapCtor.mock.calls[0] as [string, Record<string, unknown>];
    expect(containerId).toBe('home-location-map');
    // Embedded in the page: the wheel scrolls the page, not the map.
    expect(mapOptions.scrollWheelZoom).toBe(false);
    expect(mockMap.setView).toHaveBeenCalledWith([snapshot.latitude, snapshot.longitude], 16);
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
    expect(mockMap.panTo).toHaveBeenLastCalledWith([-22.9, -43.2]);

    wrapper.unmount();
    expect(mockMap.remove).toHaveBeenCalledTimes(1);
  });

  it('ignores a snapshot older than the one shown', async () => {
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    listener?.({ ...snapshot, timestamp: snapshot.timestamp - 60_000, latitude: -10, longitude: -40 });
    await flush();

    expect(mockMap.panTo).not.toHaveBeenCalled();
    expect(mockMarker.setLatLng).not.toHaveBeenCalledWith([-10, -40]);

    wrapper.unmount();
  });

  it('keeps a live update when the slower initial read returns an older snapshot', async () => {
    let resolveRead: (value: CachedLocationSnapshot | null) => void = () => undefined;
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockReturnValue(
      new Promise((resolve) => { resolveRead = resolve; })
    );
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    const live = { ...snapshot, timestamp: snapshot.timestamp + 60_000, latitude: -22.9, longitude: -43.2 };
    listener?.(live);
    await flush();
    resolveRead(snapshot);
    await flush();

    expect(MapCtor).toHaveBeenCalledTimes(1);
    expect(mockMap.setView).toHaveBeenCalledWith([-22.9, -43.2], 16);
    expect(mockMap.setView).not.toHaveBeenCalledWith([snapshot.latitude, snapshot.longitude], expect.anything());
    expect(mockMap.panTo).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('offers a retry when the saved snapshot cannot be read, and shows the map once it loads', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const read = jest.spyOn(repository, 'getLatestLocationSnapshot')
      .mockRejectedValueOnce(new Error('IndexedDB unavailable'))
      .mockResolvedValueOnce(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    expect(wrapper.text()).toContain('Não foi possível carregar a última localização salva.');
    expect(wrapper.text()).not.toContain('Aguardando localização...');
    expect(MapCtor).not.toHaveBeenCalled();

    await wrapper.get('[data-testid="location-map-retry"]').trigger('click');
    await flush();

    expect(read).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-testid="location-map-retry"]').exists()).toBe(false);
    expect(MapCtor).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="home-location-map"]').isVisible()).toBe(true);

    wrapper.unmount();
  });

  it('clears the read error when a live update arrives', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockRejectedValue(new Error('IndexedDB unavailable'));
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();
    expect(wrapper.find('[data-testid="location-map-retry"]').exists()).toBe(true);

    listener?.(snapshot);
    await flush();

    expect(wrapper.find('[data-testid="location-map-retry"]').exists()).toBe(false);
    expect(MapCtor).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('falls back to a link when the map cannot be created', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    MapCtor.mockImplementationOnce(() => { throw new Error('Map container not found'); });
    jest.spyOn(repository, 'getLatestLocationSnapshot').mockResolvedValue(snapshot);
    const wrapper = mount(LocationMap, { attachTo: document.body });
    await flush();

    expect(wrapper.text()).toContain('Mapa indisponível');
    expect(wrapper.get('a[href="#/map"]').exists()).toBe(true);

    wrapper.unmount();
  });
});
