/**
 * MapLibreDisplayer
 * Manages an inline MapLibre GL JS map that shows the current GPS position.
 *
 * Usage:
 *   const displayer = new MapLibreDisplayer('maplibre-map', 'map-toggle-btn');
 *   displayer.bindToggleButton();
 *   // On each new position:
 *   displayer.updatePosition(lat, lon);
 */

import 'maplibre-gl/dist/maplibre-gl.css';
// Namespace import: maplibre-gl 6 ships ESM with no default export.
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap, Marker, MapMouseEvent, StyleSpecification } from 'maplibre-gl';
// maplibre-gl 6 loads its worker from a separate file, located at runtime
// relative to its own module URL. After bundling that URL points into
// dist/assets/, where the file is not, and every map shows "Worker failed to
// load". `?url` makes Vite emit the worker as an asset and gives us its URL.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

// Must run before the first Map is created. Guarded because test doubles of
// maplibre-gl do not all provide it.
if (typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(maplibreWorkerUrl);
}

/** Free MapLibre demo tile style — no API key required. */
const TILE_STYLE = 'https://demotiles.maplibre.org/style.json';

/** Default zoom level when centering on the user's position. */
const DEFAULT_ZOOM = 3;

/** Street-level zoom: a few blocks around the user's position. */
export const STREET_ZOOM = 16;

/** Shown until the first position is known (Brasília). */
const FALLBACK_CENTER = { lat: -15.793889, lon: -47.882778 };

/** Zoom for the fallback center: the whole of Brazil. */
const FALLBACK_ZOOM = 3;

/**
 * Street-level raster style built on the standard OpenStreetMap tiles —
 * no API key required. The OSM tile usage policy requires the attribution,
 * which MapLibre's attribution control renders from the source.
 */
export const OSM_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

/** pt-BR help text shown when cooperative gestures block a scroll or one-finger drag. */
const COOPERATIVE_GESTURES_LOCALE = {
  'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + rolagem para aproximar o mapa',
  'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + rolagem para aproximar o mapa',
  'CooperativeGesturesHandler.MobileHelpText': 'Use dois dedos para mover o mapa',
};

export interface MapLibreDisplayerOptions {
  /** Style URL or inline style. Defaults to the MapLibre demo tiles. */
  style?: string | StyleSpecification;
  /** Zoom applied when the map centers on a known position. Defaults to 3. */
  zoom?: number;
  /**
   * Require Ctrl/⌘ + scroll to zoom and two fingers to pan, so a map embedded
   * in a scrolling page does not capture the page scroll.
   */
  cooperativeGestures?: boolean;
}

export class MapLibreDisplayer {
  private _mapContainerId: string;
  private _toggleButtonId: string;
  private _map: MapLibreMap | null;
  private _marker: Marker | null;
  private _pendingLat: number | null;
  private _pendingLon: number | null;
  private _mapClickSubscribers: Set<(lat: number, lon: number) => void>;
  private _options: MapLibreDisplayerOptions;

  /**
   * @param {string} mapContainerId - ID of the div that will host the map canvas.
   * @param {string} toggleButtonId  - ID of the button that shows/hides the map.
   * @param {MapLibreDisplayerOptions} [options] - Style, zoom and gesture overrides.
   */
  constructor(mapContainerId: string, toggleButtonId: string, options: MapLibreDisplayerOptions = {}) {
    this._options = options;
    this._mapContainerId = mapContainerId;
    this._toggleButtonId = toggleButtonId;
    this._map = null;
    this._marker = null;
    this._pendingLat = null;
    this._pendingLon = null;
    this._mapClickSubscribers = new Set();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Initialise the map immediately without a toggle button.
   * Use this in Vue composable context where the map container is always visible.
   */
  mount(): void {
    if (!this._map) {
      this._initMap();
    } else {
      this._map.resize();
    }
  }

  /**
   * Bind the toggle button click to show/hide the map container.
   * Call once after the DOM is ready.
   */
  bindToggleButton(): void {
    const btn = document.getElementById(this._toggleButtonId);
    if (!btn) return;
    btn.addEventListener('click', () => this._toggle());
  }

  /**
   * Update the map center and marker with a new GPS position.
   * If the map has not been initialised yet, the position is stored and
   * applied when the user opens the map for the first time.
   *
   * @param {number} lat - Latitude in decimal degrees.
   * @param {number} lon - Longitude in decimal degrees.
   */
  updatePosition(lat: number, lon: number): void {
    const hadPosition = this._hasPosition();
    this._pendingLat = lat;
    this._pendingLon = lon;

    if (!this._map) return; // will be applied on first open

    if (hadPosition) {
      // Keep whatever zoom the user chose.
      this._map.setCenter([lon, lat]);
    } else {
      // The map was showing the fallback: move to the first known position
      // at the zoom meant for it.
      this._map.jumpTo({ center: [lon, lat], zoom: this._options.zoom ?? DEFAULT_ZOOM });
    }

    if (this._marker) {
      this._marker.setLngLat([lon, lat]);
    } else {
      this._createMarker(lat, lon);
    }
  }

  onMapClick(handler: (lat: number, lon: number) => void): void {
    this._mapClickSubscribers.add(handler);
  }

  offMapClick(handler: (lat: number, lon: number) => void): void {
    this._mapClickSubscribers.delete(handler);
  }

  /** Whether the underlying MapLibre map has been created. */
  isMounted(): boolean {
    return this._map !== null;
  }

  /**
   * Tear down the MapLibre map (WebGL context, listeners, marker).
   * The displayer can be mounted again afterwards.
   */
  destroy(): void {
    this._marker?.remove();
    this._marker = null;
    this._map?.remove();
    this._map = null;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _toggle(): void {
    const container = document.getElementById(this._mapContainerId);
    const btn = document.getElementById(this._toggleButtonId);
    if (!container) return;

    const isHidden = container.hidden;
    container.hidden = !isHidden;

    if (btn) {
      btn.setAttribute('aria-expanded', String(isHidden));
      const label = isHidden ? 'Esconder mapa' : 'Ver no Mapa';
      const textSpan = btn.querySelector('.button-text');
      if (textSpan) textSpan.textContent = label;
    }

    if (isHidden) {
      // Opening — initialise map lazily on first open
      if (!this._map) {
        this._initMap();
      } else {
        // Re-trigger resize in case the container was hidden during init
        this._map.resize();
      }
    }
  }

  private _hasPosition(): boolean {
    return this._pendingLat !== null && this._pendingLon !== null;
  }

  private _initMap(): void {
    const hasPosition = this._hasPosition();
    const lat = this._pendingLat ?? FALLBACK_CENTER.lat;
    const lon = this._pendingLon ?? FALLBACK_CENTER.lon;

    this._map = new maplibregl.Map({
      container: this._mapContainerId,
      style: this._options.style ?? TILE_STYLE,
      center: [lon, lat],
      zoom: hasPosition ? (this._options.zoom ?? DEFAULT_ZOOM) : FALLBACK_ZOOM,
      ...(this._options.cooperativeGestures
        ? { cooperativeGestures: true, locale: COOPERATIVE_GESTURES_LOCALE }
        : {}),
    });

    this._map.addControl(new maplibregl.NavigationControl(), 'top-right');

    this._map.on('load', () => {
      // updatePosition() may already have placed the marker before 'load'.
      // No marker on the fallback center: it is not where the user is.
      if (!this._marker && this._pendingLat !== null && this._pendingLon !== null) {
        this._createMarker(this._pendingLat, this._pendingLon);
      }
    });

    this._map.on('click', (event: MapMouseEvent) => {
      const { lat: clickedLat, lng: clickedLon } = event.lngLat;
      this._mapClickSubscribers.forEach((handler) => handler(clickedLat, clickedLon));
    });
  }

  private _createMarker(lat: number, lon: number): void {
    this._marker = new maplibregl.Marker({ color: '#2563eb' })
      .setLngLat([lon, lat])
      .addTo(this._map!);
  }
}

export default MapLibreDisplayer;
