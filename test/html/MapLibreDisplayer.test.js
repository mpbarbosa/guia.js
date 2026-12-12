// src/html/__tests__/MapLibreDisplayer.test.js

const TILE_STYLE = 'https://demotiles.maplibre.org/style.json';
const DEFAULT_ZOOM = 3;

// Define shared mock instances at module level for access in tests
const mockMapInstance = {
  setCenter: jest.fn(),
  jumpTo: jest.fn(),
  resize: jest.fn(),
  addControl: jest.fn(),
  on: jest.fn((event, cb) => {
    if (event === 'load') cb();
  }),
};
const mockMarkerInstance = {
  setLngLat: jest.fn().mockReturnThis(),
  addTo: jest.fn(),
};
const mockMapLibre = {
  Map: jest.fn(() => mockMapInstance),
  NavigationControl: jest.fn(),
  Marker: jest.fn(() => mockMarkerInstance),
};

// ESM-compatible mock: must use unstable_mockModule + dynamic import
jest.unstable_mockModule('maplibre-gl', () => ({
  default: mockMapLibre,
  ...mockMapLibre,
}));

// Dynamic import AFTER mock registration (required for ESM static imports to be intercepted)
const { MapLibreDisplayer } = await import('../../src/html/MapLibreDisplayer');

describe('MapLibreDisplayer', () => {
  let displayer;
  let mapContainer;
  let toggleButton;
  let buttonTextSpan;

  beforeEach(() => {
    // Set up DOM elements
    document.body.innerHTML = `
      <div id="maplibre-map"></div>
      <button id="map-toggle-btn"><span class="button-text">Ver no Mapa</span></button>
    `;
    mapContainer = document.getElementById('maplibre-map');
    toggleButton = document.getElementById('map-toggle-btn');
    buttonTextSpan = toggleButton.querySelector('.button-text');
    mapContainer.hidden = true;
    displayer = new MapLibreDisplayer('maplibre-map', 'map-toggle-btn');
  });

  afterEach(() => {
    jest.clearAllMocks();
    // Restore on() implementation after clearAllMocks (preserves implementation, but be explicit)
    mockMapInstance.on.mockImplementation((event, cb) => {
      if (event === 'load') cb();
    });
    document.body.innerHTML = '';
  });

  describe('constructor', () => {
    it('initializes with correct properties', () => {
      expect(displayer._mapContainerId).toBe('maplibre-map');
      expect(displayer._toggleButtonId).toBe('map-toggle-btn');
      expect(displayer._map).toBeNull();
      expect(displayer._marker).toBeNull();
      expect(displayer._pendingLat).toBeNull();
      expect(displayer._pendingLon).toBeNull();
    });
  });

  describe('bindToggleButton', () => {
    it('binds click event to toggle button if present', () => {
      const spy = jest.spyOn(toggleButton, 'addEventListener');
      displayer.bindToggleButton();
      expect(spy).toHaveBeenCalledWith('click', expect.any(Function));
    });

    it('does nothing if toggle button is missing', () => {
      document.body.removeChild(toggleButton);
      expect(() => displayer.bindToggleButton()).not.toThrow();
    });
  });

  describe('updatePosition', () => {
    it('stores pending lat/lon if map not initialized', () => {
      displayer.updatePosition(-10, -20);
      expect(displayer._pendingLat).toBe(-10);
      expect(displayer._pendingLon).toBe(-20);
      expect(displayer._map).toBeNull();
    });

    it('jumps to the first position and creates marker on initialized map', () => {
      displayer._map = mockMapInstance;
      displayer._marker = null;
      displayer.updatePosition(1, 2);
      expect(mockMapInstance.jumpTo).toHaveBeenCalledWith({ center: [2, 1], zoom: DEFAULT_ZOOM });
      expect(mockMapInstance.setCenter).not.toHaveBeenCalled();
      expect(mockMapLibre.Marker).toHaveBeenCalledWith({ color: '#2563eb' });
    });

    it('keeps the zoom and only recenters on later positions', () => {
      displayer._map = mockMapInstance;
      displayer._marker = null;
      displayer.updatePosition(1, 2);
      mockMapInstance.jumpTo.mockClear();
      displayer.updatePosition(5, 6);
      expect(mockMapInstance.setCenter).toHaveBeenCalledWith([6, 5]);
      expect(mockMapInstance.jumpTo).not.toHaveBeenCalled();
    });

    it('updates marker position if marker exists', () => {
      displayer._map = mockMapInstance;
      displayer._marker = mockMarkerInstance;
      displayer.updatePosition(3, 4);
      expect(mockMarkerInstance.setLngLat).toHaveBeenCalledWith([4, 3]);
    });
  });

  describe('map click subscriptions', () => {
    it('notifies subscribers with clicked coordinates', () => {
      const handler = jest.fn();
      displayer.onMapClick(handler);
      displayer.mount();

      const clickHandler = mockMapInstance.on.mock.calls.find(([event]) => event === 'click')[1];
      clickHandler({ lngLat: { lat: -23.5505, lng: -46.6333 } });

      expect(handler).toHaveBeenCalledWith(-23.5505, -46.6333);
    });

    it('stops notifying a handler after it is removed', () => {
      const handler = jest.fn();
      displayer.onMapClick(handler);
      displayer.offMapClick(handler);
      displayer.mount();

      const clickHandler = mockMapInstance.on.mock.calls.find(([event]) => event === 'click')[1];
      clickHandler({ lngLat: { lat: -22.9068, lng: -43.1729 } });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('_toggle', () => {
    it('shows map container and initializes map on first open', () => {
      expect(mapContainer.hidden).toBe(true);
      displayer._toggle();
      expect(mapContainer.hidden).toBe(false);
      expect(toggleButton.getAttribute('aria-expanded')).toBe('true');
      expect(buttonTextSpan.textContent).toBe('Esconder mapa');
      expect(mockMapLibre.Map).toHaveBeenCalledWith({
        container: 'maplibre-map',
        style: TILE_STYLE,
        center: [-47.882778, -15.793889],
        zoom: DEFAULT_ZOOM,
      });
    });

    it('applies pending lat/lon on first open', () => {
      displayer._pendingLat = 5;
      displayer._pendingLon = 6;
      displayer._toggle();
      expect(mockMapLibre.Map).toHaveBeenCalledWith({
        container: 'maplibre-map',
        style: TILE_STYLE,
        center: [6, 5],
        zoom: DEFAULT_ZOOM,
      });
    });

    it('resizes map if already initialized', () => {
      displayer._map = mockMapInstance;
      mapContainer.hidden = true;
      displayer._toggle(); // open
      displayer._toggle(); // close
      displayer._toggle(); // open again
      expect(mockMapInstance.resize).toHaveBeenCalled();
    });

    it('hides map container and updates button label on close', () => {
      mapContainer.hidden = false;
      displayer._map = mockMapInstance;
      displayer._toggle();
      expect(mapContainer.hidden).toBe(true);
      expect(toggleButton.getAttribute('aria-expanded')).toBe('false');
      expect(buttonTextSpan.textContent).toBe('Ver no Mapa');
    });

    it('does nothing if map container is missing', () => {
      document.body.removeChild(mapContainer);
      expect(() => displayer._toggle()).not.toThrow();
    });

    it('does not fail if button is missing', () => {
      document.body.removeChild(toggleButton);
      expect(() => displayer._toggle()).not.toThrow();
    });

    it('does not fail if button text span is missing', () => {
      buttonTextSpan.remove();
      expect(() => displayer._toggle()).not.toThrow();
    });
  });

  describe('_initMap', () => {
    it('initializes map with pending lat/lon if set', () => {
      displayer._pendingLat = 7;
      displayer._pendingLon = 8;
      displayer._initMap();
      expect(mockMapLibre.Map).toHaveBeenCalledWith({
        container: 'maplibre-map',
        style: TILE_STYLE,
        center: [8, 7],
        zoom: DEFAULT_ZOOM,
      });
      expect(mockMapLibre.NavigationControl).toHaveBeenCalled();
      expect(mockMapInstance.addControl).toHaveBeenCalled();
      expect(mockMapInstance.on).toHaveBeenCalledWith('load', expect.any(Function));
      expect(mockMapInstance.on).toHaveBeenCalledWith('click', expect.any(Function));
    });

    it('initializes map with default Brasília coordinates if no pending lat/lon', () => {
      displayer._initMap();
      expect(mockMapLibre.Map).toHaveBeenCalledWith({
        container: 'maplibre-map',
        style: TILE_STYLE,
        center: [-47.882778, -15.793889],
        zoom: DEFAULT_ZOOM,
      });
    });
  });

  describe('_createMarker', () => {
    it('creates marker and adds to map', () => {
      displayer._map = mockMapInstance;
      displayer._createMarker(9, 10);
      expect(mockMapLibre.Marker).toHaveBeenCalledWith({ color: '#2563eb' });
      expect(mockMarkerInstance.setLngLat).toHaveBeenCalledWith([10, 9]);
      expect(mockMarkerInstance.addTo).toHaveBeenCalledWith(mockMapInstance);
    });
  });

  describe('mount()', () => {
    it('initialises a MapLibre Map on first call', () => {
      displayer.mount();
      expect(mockMapLibre.Map).toHaveBeenCalledWith(
        expect.objectContaining({ container: 'maplibre-map' })
      );
    });

    it('uses Brasília fallback coords when no position has been set', () => {
      displayer.mount();
      expect(mockMapLibre.Map).toHaveBeenCalledWith(
        expect.objectContaining({ center: [-47.882778, -15.793889] })
      );
    });

    it('uses pending position when updatePosition was called before mount', () => {
      displayer.updatePosition(-23.5505, -46.6333);
      displayer.mount();
      expect(mockMapLibre.Map).toHaveBeenCalledWith(
        expect.objectContaining({ center: [-46.6333, -23.5505] })
      );
    });

    it('calls resize() instead of creating a second Map on subsequent calls', () => {
      displayer.mount();
      displayer.mount();
      expect(mockMapLibre.Map).toHaveBeenCalledTimes(1);
      expect(mockMapInstance.resize).toHaveBeenCalledTimes(1);
    });
  });

  describe('integration: toggle and updatePosition', () => {
    it('applies pending position when map is opened', () => {
      displayer.updatePosition(11, 12);
      displayer._toggle();
      expect(mockMapLibre.Map).toHaveBeenCalledWith({
        container: 'maplibre-map',
        style: TILE_STYLE,
        center: [12, 11],
        zoom: DEFAULT_ZOOM,
      });
      expect(mockMarkerInstance.setLngLat).toHaveBeenCalledWith([12, 11]);
    });

    it('moves from the fallback to the first position and places the marker there', () => {
      displayer._toggle(); // open map on the Brasília fallback
      expect(mockMapLibre.Marker).not.toHaveBeenCalled();
      displayer.updatePosition(13, 14);
      expect(mockMapInstance.jumpTo).toHaveBeenCalledWith({ center: [14, 13], zoom: DEFAULT_ZOOM });
      expect(mockMarkerInstance.setLngLat).toHaveBeenCalledWith([14, 13]);
    });

    it('uses the configured zoom for the first position after the fallback', () => {
      const street = new MapLibreDisplayer('maplibre-map', 'map-toggle-btn', { zoom: 16 });
      street.mount();
      expect(mockMapLibre.Map).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 3 }));
      street.updatePosition(13, 14);
      expect(mockMapInstance.jumpTo).toHaveBeenCalledWith({ center: [14, 13], zoom: 16 });
    });
  });
});
