/**
 * @jest-environment jsdom
 */

// Mock leaflet (package name - required by LeafletMapDisplayer internals)
let lastMapCenter = null;
const mockMapInstance = {
  setView: jest.fn((center) => { lastMapCenter = center; return mockMapInstance; }),
  panTo: jest.fn(),
  invalidateSize: jest.fn(),
  on: jest.fn(),
  remove: jest.fn(),
};
const mockMarkerInstance = { setLatLng: jest.fn().mockReturnThis(), addTo: jest.fn().mockReturnThis() };
const setCoordinatesMock = jest.fn();
const fetchAddressMock = jest.fn();
const getLatestLocationSnapshotMock = jest.fn();
let capturedSnapshotListener = null;
const mockSnapshotUnsubscribe = jest.fn();
const mockSnapshotSubscribe = jest.fn((listener) => {
  capturedSnapshotListener = listener;
  return mockSnapshotUnsubscribe;
});
const mapConstructorMock = jest.fn(() => mockMapInstance);

const leafletMock = {
  map: mapConstructorMock,
  tileLayer: jest.fn(() => ({ addTo: jest.fn() })),
  marker: jest.fn(() => mockMarkerInstance),
  divIcon: jest.fn(() => ({})),
  control: { zoom: jest.fn(() => ({ addTo: jest.fn() })) },
};
jest.unstable_mockModule('leaflet', () => ({
  __esModule: true,
  default: leafletMock,
  ...leafletMock,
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
    lastMapCenter = null;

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

    mockMapInstance.invalidateSize.mockClear();
    mockMapInstance.panTo.mockClear();
    mockMapInstance.setView.mockClear();
    leafletMock.marker.mockClear();
    mockMapInstance.on.mockClear();
    mockMapInstance.remove.mockClear();
    mockMarkerInstance.setLatLng.mockClear();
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

      expect(lastMapCenter).toEqual([-23.55052, -46.63331]);
      expect(getLatestLocationSnapshotMock).not.toHaveBeenCalled();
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
      expect(lastMapCenter).toEqual([-23.55052, -46.63331]);
      expect(result.street.value).toBe('Rua Elói Cerqueira');
      expect(result.neighborhood.value).toBe('Belém');
      expect(result.city.value).toBe('São Paulo');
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
      clickHandler({ latlng: { lat: -22.97196, lng: -43.18254 } });
      mockMapInstance.panTo.mockClear();

      result.returnToLivePosition();

      expect(mockMapInstance.panTo).toHaveBeenCalledWith([-23.55052, -46.63331]);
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

      expect(lastMapCenter).toEqual([-23.55052, -46.63331]);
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
      expect(lastMapCenter).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('position observer', () => {
    beforeEach(async () => { await mountedCb(); });

    it('opens on Brazil without a marker when no position is known yet', () => {
      expect(mockMapInstance.setView).toHaveBeenCalledWith([-15.793889, -47.882778], 4);
      expect(leafletMock.marker).not.toHaveBeenCalled();
    });

    it('moves to the first position at city zoom, then only pans', () => {
      capturedPosObserver.update({ latitude: -22.9068, longitude: -43.1729 });
      expect(mockMapInstance.setView).toHaveBeenLastCalledWith([-22.9068, -43.1729], 11);
      expect(mockMapInstance.panTo).not.toHaveBeenCalled();

      capturedPosObserver.update({ latitude: -22.9035, longitude: -43.2096 });
      expect(mockMapInstance.panTo).toHaveBeenCalledWith([-22.9035, -43.2096]);
    });

    it('skips update when coordinates are null', () => {
      mockMapInstance.setView.mockClear();
      capturedPosObserver.update({ latitude: null, longitude: null });
      expect(mockMapInstance.panTo).not.toHaveBeenCalled();
      expect(mockMapInstance.setView).not.toHaveBeenCalled();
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
      clickHandler({ latlng: { lat, lng: lon } });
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
      expect(mockMapInstance.setView).toHaveBeenLastCalledWith([-23.55052, -46.63331], 11);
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

      mockMapInstance.panTo.mockClear();
      capturedPosObserver.update({ latitude: -22.9035, longitude: -43.2096 });

      expect(mockMapInstance.panTo).not.toHaveBeenCalled();

      result.returnToLivePosition();

      expect(result.isManualMode.value).toBe(false);
      expect(mockMapInstance.panTo).toHaveBeenCalledWith([-22.9035, -43.2096]);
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

    it('removes the Leaflet map', () => {
      expect(mockMapInstance.remove).toHaveBeenCalledTimes(1);
    });
  });
});
