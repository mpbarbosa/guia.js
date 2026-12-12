/**
 * LeafletMapDisplayer
 * Manages an inline Leaflet map, drawn with OpenStreetMap tiles, that shows
 * the current GPS position.
 *
 * Usage:
 *   const displayer = new LeafletMapDisplayer('location-map', 'map-toggle-btn');
 *   displayer.bindToggleButton();
 *   // On each new position:
 *   displayer.updatePosition(lat, lon);
 */

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import type { LeafletMouseEvent, Map as LeafletMap, Marker } from 'leaflet';

/**
 * Standard OpenStreetMap raster tiles — no API key required. The OSM tile
 * usage policy requires the attribution, which Leaflet's attribution control
 * shows from the layer.
 */
const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
const OSM_MAX_ZOOM = 19;

/**
 * Default zoom level when centering on the user's position: a city and its
 * surroundings (in São Paulo, about Osasco to São Bernardo), with street
 * names readable on the main roads.
 */
const DEFAULT_ZOOM = 11;

/** Street-level zoom: a few blocks around the user's position. */
export const STREET_ZOOM = 16;

/** Brasília, shown until the first position arrives. */
const FALLBACK_LAT = -15.793889;
const FALLBACK_LON = -47.882778;

/** Zoom for the fallback center: the whole of Brazil. */
const FALLBACK_ZOOM = 4;

const MARKER_COLOR = '#2563eb';

/**
 * Teardrop pin drawn inline, so the marker needs no image files: Leaflet's
 * default icon locates its PNGs from the stylesheet URL, which a bundler moves.
 */
const MARKER_ICON = L.divIcon({
  className: 'location-map-marker',
  html:
    '<svg xmlns="http://www.w3.org/2000/svg" width="27" height="41" viewBox="0 0 27 41" aria-hidden="true">' +
    `<path fill="${MARKER_COLOR}" stroke="#ffffff" stroke-width="1.5" d="M13.5 1C6.6 1 1 6.6 1 13.5 1 23 13.5 40 13.5 40S26 23 26 13.5C26 6.6 20.4 1 13.5 1z"/>` +
    '<circle cx="13.5" cy="13.5" r="4.5" fill="#ffffff"/>' +
    '</svg>',
  iconSize: [27, 41],
  iconAnchor: [13.5, 40],
});

export interface LeafletMapDisplayerOptions {
  /** Zoom used when the map centers on a known position. Defaults to 11 (city). */
  zoom?: number;
  /**
   * For a map embedded in a scrolling page: the mouse wheel scrolls the page
   * instead of zooming, and on touch devices one finger scrolls the page
   * instead of panning the map (pinch still zooms).
   */
  embedded?: boolean;
}

export class LeafletMapDisplayer {
  private _mapContainerId: string;
  private _toggleButtonId: string;
  private _map: LeafletMap | null;
  private _marker: Marker | null;
  private _pendingLat: number | null;
  private _pendingLon: number | null;
  private _mapClickSubscribers: Set<(lat: number, lon: number) => void>;
  private _options: LeafletMapDisplayerOptions;

  /**
   * @param {string} mapContainerId - ID of the div that will host the map.
   * @param {string} toggleButtonId  - ID of the button that shows/hides the map.
   * @param {LeafletMapDisplayerOptions} [options] - Zoom and embedding overrides.
   */
  constructor(mapContainerId: string, toggleButtonId: string, options: LeafletMapDisplayerOptions = {}) {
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
      this._map.invalidateSize();
    }
  }

  /**
   * Tear down the Leaflet map (layers, DOM listeners, window resize handler).
   * The displayer can be mounted again afterwards; the last position is kept.
   */
  destroy(): void {
    this._map?.remove();
    this._map = null;
    this._marker = null;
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
      this._map.panTo([lat, lon]);
    } else {
      // The map was showing the fallback: move to the first known position
      // at the zoom meant for it.
      this._map.setView([lat, lon], this._positionZoom());
    }

    if (this._marker) {
      this._marker.setLatLng([lat, lon]);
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

  /** Whether the underlying Leaflet map has been created. */
  isMounted(): boolean {
    return this._map !== null;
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
        // Re-measure in case the container was hidden during init
        this._map.invalidateSize();
      }
    }
  }

  private _hasPosition(): boolean {
    return this._pendingLat !== null && this._pendingLon !== null;
  }

  private _positionZoom(): number {
    return this._options.zoom ?? DEFAULT_ZOOM;
  }

  private _initMap(): void {
    const hasPosition = this._hasPosition();
    const lat = this._pendingLat ?? FALLBACK_LAT;
    const lon = this._pendingLon ?? FALLBACK_LON;
    const embedded = this._options.embedded === true;

    // Zoom buttons go top-right: the map views overlay their own cards top-left.
    this._map = L.map(this._mapContainerId, {
      zoomControl: false,
      ...(embedded ? { scrollWheelZoom: false, dragging: !L.Browser.mobile } : {}),
    }).setView([lat, lon], hasPosition ? this._positionZoom() : FALLBACK_ZOOM);
    L.control.zoom({ position: 'topright' }).addTo(this._map);

    L.tileLayer(OSM_TILE_URL, {
      maxZoom: OSM_MAX_ZOOM,
      attribution: OSM_ATTRIBUTION,
    }).addTo(this._map);

    // No marker on the fallback center: it is not where the user is.
    if (hasPosition) {
      this._createMarker(lat, lon);
    }

    this._map.on('click', (event: LeafletMouseEvent) => {
      const { lat: clickedLat, lng: clickedLon } = event.latlng;
      this._mapClickSubscribers.forEach((handler) => handler(clickedLat, clickedLon));
    });
  }

  private _createMarker(lat: number, lon: number): void {
    // Not interactive, so a tap on the pin still reaches the map click handler.
    this._marker = L.marker([lat, lon], {
      icon: MARKER_ICON,
      interactive: false,
      keyboard: false,
    }).addTo(this._map!);
  }
}

export default LeafletMapDisplayer;
