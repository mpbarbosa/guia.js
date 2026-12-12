/**
 * @jest-environment jsdom
 */

// Mock maplibre-gl (package name - required by MapLibreDisplayer internals)
let lastMapOptions = null;
const mockMapInstance = {
  setCenter: jest.fn(),
  jumpTo: jest.fn(),
  resize: jest.fn(),
  addControl: jest.fn(),
  on: jest.fn((event, cb) => { if (event === 'load') cb(); }),
};
const mockMarkerInstance = { setLngLat: jest.fn().mockReturnThis(), addTo: jest.fn() };
const setCoordinatesMock = jest.fn();
const fetchAddressMock = jest.fn();
const getLatestLocationSnapshotMock = jest.fn();
let capturedSnapshotListener = null;
const mockSnapshotUnsubscribe = jest.fn();
const mockSnapshotSubscribe = jest.fn((listener) => {
  capturedSnapshotListener = listener;
  return mockSnapshotUnsubscribe;
});
const mapConstructorMock = jest.fn((options) => {
  lastMapOptions = options;
  return mockMapInstance;
});

const mapLibreMock = {
  Map: mapConstructorMock,
  Marker: jest.fn(() => mockMarkerInstance),
  NavigationControl: jest.fn(),
};
jest.unstable_mockModule('maplibre-gl', () => ({
  __esModule: true,
  default: mapLibreMock,
  ...mapLibreMock,
}));

// Mock vue lifecycle hooks (package name)
let mountedCb = null;
let unmountedCb = null;
const refImpl = (initial) => {
  let _v = initial;
  return Object.defineProperty({}, 'value', { get: () => _v, set: (v) => { _v = v; }, enumerable: true });
};
jest.unstable_mockModule('vue', () => ({
  __esModule: true,
  ref: jest.fn(refImpl),
  computed: jest.fn((getter) =>
    Object.defineProperty({}, 'value', { get: getter, enumerable: true })
  ),
  onMounted: jest.fn((cb) => { mountedCb = cb; }),
  onUnmounted: jest.fn((cb) => { unmountedCb = cb; }),
}));

// Import modules after mocks are registered
const PositionManagerMod = await import('../../src/core/PositionManager');
const { useMapDisplayer } = await import('../../src/composables/useMapDisplayer');

const PositionManager = PositionManagerMod.default;

describe('useMapDisplayer', () => {
  let result;
  let mockPosSubscribe, mockPosUnsubscribe;
  let capturedPosObserver;
  let positionManagerState;

  beforeEach(() => {
    mountedCb = null;
    unmountedCb = null;
    capturedPosObserver = null;
    capturedSnapshotListener = null;
    positionManagerState = {
      latitude: undefined,
      longitude: undefined,
    };
    lastMapOptions = null;

    mockPosSubscribe = jest.fn((obs) => { capturedPosObserver = obs; });
    mockPosUnsubscribe = jest.fn();
    mockSnapshotSubscribe.mockClear();
    mockSnapshotUnsubscribe.mockClear();

    jest.spyOn(PositionManager, 'getInstance').mockReturnValue({
      subscribe: mockPosSubscribe,
      unsubscribe: mockPosUnsubscribe,
      get latitude() { return positionManagerState.latitude; },
      get longitude() { return positionManagerState.longitude; },
    });

    mockMapInstance.resize.mockClear();
    mockMapInstance.setCenter.mockClear();
    mockMapInstance.jumpTo.mockClear();
    mockMapInstance.on.mockClear();
    mockMapInstance.on.mockImplementation((event, cb) => { if (event === 'load') cb(); });
    mockMarkerInstance.setLngLat.mockClear();
    mapConstructorMock.mockClear();
    setCoordinatesMock.mockClear();
    fetchAddressMock.mockReset();
    getLatestLocationSnapshotMock.mockReset();
    getLatestLocationSnapshotMock.mockResolvedValue(null);

    result = useMapDisplayer({
      createReverseGeocoder: () => ({
        setCoordinates: setCoordinatesMock,
        fetchAddress: fetchAddressMock,
      }),
      locationSnapshotRepository: {
        getLatestLocationSnapshot: getLatestLocationSnapshotMock,
        subscribe: mockSnapshotSubscribe,
      },
    });
  });

  afterEach(() => jest.restoreAllMocks());

  // ---------------------------------------------------------------------------
  describe('initial state', () => {
    it('returns street ref defaulting to "Aguardando..."', () => {
      expect(result.street.value).toBe('Aguardando...');
    });

    it('returns neighborhood ref defaulting to "—"', () => {
      expect(result.neighborhood.value).toBe('—');
    });

    it('returns city ref defaulting to "—"', () => {
      expect(result.city.value).toBe('—');
    });

    it('returns live mode metadata by default', () => {
      expect(result.locationTitle.value).toBe('Localização Atual');
      expect(result.isManualMode.value).toBe(false);
      expect(result.manualLocationError.value).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('onMounted callback', () => {
    it('subscribes to PositionManager', async () => {
      await mountedCb();
      expect(mockPosSubscribe).toHaveBeenCalledTimes(1);
    });

    it('subscribes to the location snapshot repository', async () => {
      await mountedCb();
      expect(mockSnapshotSubscribe).toHaveBeenCalledTimes(1);
    });

    it('registers a map click listener through the displayer', async () => {
      await mountedCb();
      expect(mockMapInstance.on).toHaveBeenCalledWith('click', expect.any(Function));
    });

    it('seeds the map from the current live position before mounting', async () => {
      positionManagerState.latitude = -23.55052;
      positionManagerState.longitude = -46.63331;

      result = useMapDisplayer({
        createReverseGeocoder: () => ({
          setCoordinates: setCoordinatesMock,
          fetchAddress: fetchAddressMock,
        }),
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      await mountedCb();

      expect(lastMapOptions?.center).toEqual([-46.63331, -23.55052]);
      expect(getLatestLocationSnapshotMock).not.toHaveBeenCalled();
    });

    it('opens on the current location at street level with OSM tiles', async () => {
      positionManagerState.latitude = -23.55052;
      positionManagerState.longitude = -46.63331;

      result = useMapDisplayer({
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      await mountedCb();

      expect(lastMapOptions?.center).toEqual([-46.63331, -23.55052]);
      expect(lastMapOptions?.zoom).toBe(16);
      expect(lastMapOptions?.style?.sources?.osm?.tiles).toEqual([
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      ]);
    });

    it('jumps to street level on the first position when it opened on the fallback', async () => {
      result = useMapDisplayer({
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      await mountedCb();
      expect(lastMapOptions?.zoom).toBe(3);

      capturedPosObserver.update({ latitude: -22.9068, longitude: -43.1729 });

      expect(mockMapInstance.jumpTo).toHaveBeenCalledWith({ center: [-43.1729, -22.9068], zoom: 16 });
    });

    it('returns to the saved location when GPS has not reported yet', async () => {
      getLatestLocationSnapshotMock.mockResolvedValue({
        latitude: -23.55052,
        longitude: -46.63331,
        timestamp: Date.now(),
        address: null,
      });
      fetchAddressMock.mockResolvedValue({});

      result = useMapDisplayer({
        createReverseGeocoder: () => ({
          setCoordinates: setCoordinatesMock,
          fetchAddress: fetchAddressMock,
        }),
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      await mountedCb();
      const clickHandler = mockMapInstance.on.mock.calls.find(([event]) => event === 'click')?.[1];
      clickHandler({ lngLat: { lat: -22.97196, lng: -43.18254 } });
      mockMapInstance.setCenter.mockClear();

      result.returnToLivePosition();

      expect(mockMapInstance.setCenter).toHaveBeenCalledWith([-46.63331, -23.55052]);
    });

    it('falls back to the persisted snapshot when no live position exists yet', async () => {
      getLatestLocationSnapshotMock.mockResolvedValue({
        latitude: -23.55052,
        longitude: -46.63331,
        timestamp: Date.now(),
        address: {
          logradouro: 'Rua Elói Cerqueira',
          bairro: 'Belém',
          municipio: 'São Paulo',
          siglaUF: 'SP',
          displayText: 'Rua Elói Cerqueira, Belém, São Paulo, SP',
        },
      });

      result = useMapDisplayer({
        createReverseGeocoder: () => ({
          setCoordinates: setCoordinatesMock,
          fetchAddress: fetchAddressMock,
        }),
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      await mountedCb();

      expect(getLatestLocationSnapshotMock).toHaveBeenCalledTimes(1);
      expect(lastMapOptions?.center).toEqual([-46.63331, -23.55052]);
      expect(result.street.value).toBe('Rua Elói Cerqueira');
      expect(result.neighborhood.value).toBe('Belém');
      expect(result.city.value).toBe('São Paulo');
    });

    it('does not let a slower snapshot override a live position that arrives first', async () => {
      let resolveSnapshot;
      getLatestLocationSnapshotMock.mockImplementation(
        () => new Promise((resolve) => { resolveSnapshot = resolve; })
      );

      result = useMapDisplayer({
        createReverseGeocoder: () => ({
          setCoordinates: setCoordinatesMock,
          fetchAddress: fetchAddressMock,
        }),
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      const mountPromise = mountedCb();
      capturedPosObserver.update({ latitude: -23.55052, longitude: -46.63331 });
      resolveSnapshot({
        latitude: -12.9714,
        longitude: -38.5014,
        timestamp: Date.now(),
        address: {
          logradouro: 'Praça Municipal',
          bairro: 'Centro',
          municipio: 'Salvador',
          siglaUF: 'BA',
          displayText: 'Praça Municipal, Centro, Salvador, BA',
        },
      });
      await mountPromise;

      expect(lastMapOptions?.center).toEqual([-46.63331, -23.55052]);
      expect(result.city.value).not.toBe('Salvador');
    });

    it('does not mount after unmounting while snapshot seeding is still pending', async () => {
      let resolveSnapshot;
      getLatestLocationSnapshotMock.mockImplementation(
        () => new Promise((resolve) => { resolveSnapshot = resolve; })
      );

      result = useMapDisplayer({
        createReverseGeocoder: () => ({
          setCoordinates: setCoordinatesMock,
          fetchAddress: fetchAddressMock,
        }),
        locationSnapshotRepository: {
          getLatestLocationSnapshot: getLatestLocationSnapshotMock,
          subscribe: mockSnapshotSubscribe,
        },
      });

      const mountPromise = mountedCb();
      unmountedCb();
      resolveSnapshot(null);

      await expect(mountPromise).resolves.toBeUndefined();
      expect(lastMapOptions).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('position observer', () => {
    beforeEach(async () => { await mountedCb(); });

    it('forwards coordinates to updatePosition', () => {
      capturedPosObserver.update({ latitude: -22.9068, longitude: -43.1729 });
      capturedPosObserver.update({ latitude: -22.9035, longitude: -43.2096 });
      expect(mockMapInstance.setCenter).toHaveBeenCalledWith([-43.2096, -22.9035]);
    });

    it('skips update when coordinates are null', () => {
      capturedPosObserver.update({ latitude: null, longitude: null });
      expect(mockMapInstance.setCenter).not.toHaveBeenCalled();
      expect(mockMapInstance.jumpTo).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('snapshot address listener', () => {
    beforeEach(async () => { await mountedCb(); });

    const snapshot = (address) => ({ latitude: 0, longitude: 0, timestamp: 0, address });

    it('updates street, neighborhood, city refs', () => {
      capturedSnapshotListener(
        snapshot({ logradouro: 'Rua das Flores', bairro: 'Centro', municipio: 'Paraty', displayText: '' })
      );
      expect(result.street.value).toBe('Rua das Flores');
      expect(result.neighborhood.value).toBe('Centro');
      expect(result.city.value).toBe('Paraty');
    });

    it('keeps placeholders when address fields are null', () => {
      capturedSnapshotListener(
        snapshot({ logradouro: null, bairro: null, municipio: null, displayText: '' })
      );
      expect(result.street.value).toBe('Aguardando...');
      expect(result.neighborhood.value).toBe('—');
      expect(result.city.value).toBe('—');
    });

    it('does nothing when the snapshot is null', () => {
      capturedSnapshotListener(null);
      expect(result.street.value).toBe('Aguardando...');
    });

    it('falls back to distrito when bairro is unavailable', () => {
      capturedSnapshotListener(
        snapshot({
          logradouro: 'Rua da Matriz',
          bairro: null,
          distrito: 'Distrito Sede',
          municipio: 'Paraty',
          displayText: '',
        })
      );

      expect(result.neighborhood.value).toBe('Distrito Sede');
    });
  });

  // ---------------------------------------------------------------------------
  describe('manual map selection', () => {
    beforeEach(async () => { await mountedCb(); });

    function triggerMapClick(lat, lon) {
      const clickHandler = mockMapInstance.on.mock.calls.find(([event]) => event === 'click')?.[1];
      clickHandler({ lngLat: { lat, lng: lon } });
    }

    it('switches to manual mode and reverse geocodes the clicked point', async () => {
      fetchAddressMock.mockResolvedValue({
        street: 'Praça da Sé',
        neighborhood: 'Centro Histórico',
        city: 'São Paulo',
        state: 'São Paulo',
        stateCode: 'SP',
        country: 'Brasil',
      });

      triggerMapClick(-23.55052, -46.63331);
      await Promise.resolve();

      expect(result.isManualMode.value).toBe(true);
      expect(result.locationTitle.value).toBe('Localização Selecionada');
      expect(setCoordinatesMock).toHaveBeenCalledWith(-23.55052, -46.63331);
      expect(fetchAddressMock).toHaveBeenCalledTimes(1);
      // First position on a map opened on the fallback: zooms in on it.
      expect(mockMapInstance.jumpTo).toHaveBeenCalledWith({ center: [-46.63331, -23.55052], zoom: 16 });
      expect(result.street.value).toBe('Praça da Sé');
      expect(result.neighborhood.value).toBe('Centro Histórico');
      expect(result.city.value).toBe('São Paulo');
    });

    it('keeps the latest live position in memory and restores it when returning to GPS', async () => {
      capturedPosObserver.update({ latitude: -22.9068, longitude: -43.1729 });
      fetchAddressMock.mockResolvedValue({
        street: 'Av. Atlântica',
        neighborhood: 'Copacabana',
        city: 'Rio de Janeiro',
        state: 'Rio de Janeiro',
        stateCode: 'RJ',
        country: 'Brasil',
      });

      triggerMapClick(-22.97196, -43.18254);
      await Promise.resolve();

      mockMapInstance.setCenter.mockClear();
      capturedPosObserver.update({ latitude: -22.9035, longitude: -43.2096 });

      expect(mockMapInstance.setCenter).not.toHaveBeenCalled();

      result.returnToLivePosition();

      expect(result.isManualMode.value).toBe(false);
      expect(mockMapInstance.setCenter).toHaveBeenCalledWith([-43.2096, -22.9035]);
    });

    it('keeps the selected coordinates and exposes an error when reverse geocoding fails', async () => {
      fetchAddressMock.mockRejectedValue(new Error('network error'));

      triggerMapClick(-12.9714, -38.5014);
      await Promise.resolve();

      expect(result.isManualMode.value).toBe(true);
      expect(result.street.value).toBe('Lat -12.97140, Lon -38.50140');
      expect(result.manualLocationError.value).toBe(
        'Não foi possível buscar o endereço desta localização.'
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('onUnmounted callback', () => {
    beforeEach(async () => { await mountedCb(); unmountedCb(); });

    it('unsubscribes from PositionManager', () => {
      expect(mockPosUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it('unsubscribes from the location snapshot repository', () => {
      expect(mockSnapshotUnsubscribe).toHaveBeenCalledTimes(1);
    });
  });
});
