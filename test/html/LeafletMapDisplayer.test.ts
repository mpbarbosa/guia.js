/**
 * @jest-environment jsdom
 */
import { jest } from '@jest/globals';
import L from 'leaflet';
import type { Map as LeafletMap, Marker, TileLayer } from 'leaflet';
import { LeafletMapDisplayer } from '../../src/html/LeafletMapDisplayer';

// Runs real Leaflet against jsdom (no mock), so these tests see the layers,
// controls and marker the displayer actually builds.

const BRASILIA: [number, number] = [-15.793889, -47.882778];

type Internals = { _map: LeafletMap | null; _marker: Marker | null };
const internals = (d: LeafletMapDisplayer) => d as unknown as Internals;

function tileLayers(map: LeafletMap): TileLayer[] {
  const layers: TileLayer[] = [];
  map.eachLayer((layer) => {
    if (layer instanceof L.TileLayer) layers.push(layer);
  });
  return layers;
}

function markerCount(container: HTMLElement): number {
  return container.querySelectorAll('.location-map-marker').length;
}

describe('LeafletMapDisplayer', () => {
  let mapContainer: HTMLElement;
  let toggleBtn: HTMLElement;
  let displayer: LeafletMapDisplayer;

  beforeEach(() => {
    document.body.innerHTML = '';
    mapContainer = document.createElement('div');
    mapContainer.id = 'location-map';
    document.body.appendChild(mapContainer);

    toggleBtn = document.createElement('button');
    toggleBtn.id = 'map-toggle-btn';
    const textSpan = document.createElement('span');
    textSpan.className = 'button-text';
    toggleBtn.appendChild(textSpan);
    document.body.appendChild(toggleBtn);

    displayer = new LeafletMapDisplayer('location-map', 'map-toggle-btn');
  });

  afterEach(() => {
    displayer.destroy();
  });

  describe('mount', () => {
    it('creates a Leaflet map in the container, showing Brazil without a marker when there is no position', () => {
      displayer.mount();
      const map = internals(displayer)._map!;

      expect(mapContainer.classList.contains('leaflet-container')).toBe(true);
      expect(map.getCenter().lat).toBeCloseTo(BRASILIA[0], 5);
      expect(map.getCenter().lng).toBeCloseTo(BRASILIA[1], 5);
      expect(map.getZoom()).toBe(4);
      expect(markerCount(mapContainer)).toBe(0);
    });

    it('opens at city zoom on a known position', () => {
      displayer.updatePosition(-23.5505, -46.6333);
      displayer.mount();

      expect(internals(displayer)._map!.getZoom()).toBe(11);
    });

    it('uses the zoom given in the options', () => {
      const street = new LeafletMapDisplayer('location-map', '', { zoom: 16 });
      street.updatePosition(-23.5505, -46.6333);
      street.mount();

      expect(internals(street)._map!.getZoom()).toBe(16);
      street.destroy();
    });

    it('lets the page scroll over an embedded map', () => {
      const embedded = new LeafletMapDisplayer('location-map', '', { embedded: true });
      embedded.updatePosition(1, 2);
      embedded.mount();
      const map = internals(embedded)._map!;

      expect(map.scrollWheelZoom.enabled()).toBe(false);
      embedded.destroy();
    });

    it('reports whether the map exists', () => {
      expect(displayer.isMounted()).toBe(false);
      displayer.mount();
      expect(displayer.isMounted()).toBe(true);
      displayer.destroy();
      expect(displayer.isMounted()).toBe(false);
    });

    it('centres on a position given before mounting', () => {
      displayer.updatePosition(-22.9068, -43.1729);
      displayer.mount();
      const center = internals(displayer)._map!.getCenter();

      expect(center.lat).toBeCloseTo(-22.9068, 5);
      expect(center.lng).toBeCloseTo(-43.1729, 5);
    });

    it('draws OpenStreetMap tiles with the OSM attribution', () => {
      displayer.mount();
      const layers = tileLayers(internals(displayer)._map!);

      expect(layers).toHaveLength(1);
      expect((layers[0] as unknown as { _url: string })._url).toBe(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      );
      expect(layers[0].getAttribution?.()).toContain('OpenStreetMap');
      expect(mapContainer.querySelector('.leaflet-control-attribution')?.textContent).toContain(
        'OpenStreetMap',
      );
    });

    it('puts the zoom buttons top-right', () => {
      displayer.mount();

      expect(mapContainer.querySelector('.leaflet-top.leaflet-right .leaflet-control-zoom')).not.toBeNull();
      expect(mapContainer.querySelector('.leaflet-top.leaflet-left .leaflet-control-zoom')).toBeNull();
    });

    it('places the marker at the starting position', () => {
      displayer.updatePosition(1, 2);
      displayer.mount();
      const marker = internals(displayer)._marker!;

      expect(markerCount(mapContainer)).toBe(1);
      expect(marker.getLatLng().lat).toBe(1);
      expect(marker.getLatLng().lng).toBe(2);
    });

    it('re-measures instead of creating a second map when mounted again', () => {
      displayer.mount();
      const map = internals(displayer)._map!;
      const invalidateSize = jest.spyOn(map, 'invalidateSize');

      displayer.mount();

      expect(internals(displayer)._map).toBe(map);
      expect(invalidateSize).toHaveBeenCalled();
    });
  });

  describe('updatePosition', () => {
    it('only stores the position while the map is not created', () => {
      displayer.updatePosition(10, 20);

      expect(internals(displayer)._map).toBeNull();
      expect(markerCount(mapContainer)).toBe(0);
    });

    it('moves from the fallback to the first position at the position zoom', () => {
      displayer.mount();
      const map = internals(displayer)._map!;
      const setView = jest.spyOn(map, 'setView');

      displayer.updatePosition(3, 4);

      expect(setView).toHaveBeenCalledWith([3, 4], 11);
      expect(markerCount(mapContainer)).toBe(1);
    });

    it('pans to later positions, keeping the zoom, and moves the one marker', () => {
      displayer.mount();
      const map = internals(displayer)._map!;
      const panTo = jest.spyOn(map, 'panTo');

      displayer.updatePosition(3, 4);
      map.setZoom(14, { animate: false });
      displayer.updatePosition(5, 6);

      expect(panTo).toHaveBeenLastCalledWith([5, 6]);
      expect(map.getZoom()).toBe(14);
      expect(markerCount(mapContainer)).toBe(1);
      expect(internals(displayer)._marker!.getLatLng()).toEqual(L.latLng(5, 6));
    });
  });

  describe('map clicks', () => {
    it('reports the clicked latitude and longitude to subscribers', () => {
      const handler = jest.fn();
      displayer.onMapClick(handler);
      displayer.mount();

      internals(displayer)._map!.fire('click', { latlng: L.latLng(-23.5, -46.6) });

      expect(handler).toHaveBeenCalledWith(-23.5, -46.6);
    });

    it('stops reporting after offMapClick', () => {
      const handler = jest.fn();
      displayer.onMapClick(handler);
      displayer.offMapClick(handler);
      displayer.mount();

      internals(displayer)._map!.fire('click', { latlng: L.latLng(0, 0) });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('destroy', () => {
    it('removes the map so the displayer can mount again in the same container', () => {
      displayer.updatePosition(7, 8);
      displayer.mount();
      displayer.destroy();

      expect(internals(displayer)._map).toBeNull();
      expect(internals(displayer)._marker).toBeNull();

      // Leaflet throws "Map container is already initialized" if remove() did not run.
      expect(() => displayer.mount()).not.toThrow();
      expect(markerCount(mapContainer)).toBe(1);
      expect(internals(displayer)._marker!.getLatLng()).toEqual(L.latLng(7, 8));
    });

    it('is a no-op before the map exists', () => {
      expect(() => displayer.destroy()).not.toThrow();
    });
  });

  describe('toggle button', () => {
    const buttonText = () => toggleBtn.querySelector('.button-text')?.textContent;

    it('binds a click listener', () => {
      const spy = jest.spyOn(toggleBtn, 'addEventListener');
      displayer.bindToggleButton();
      expect(spy).toHaveBeenCalledWith('click', expect.any(Function));
    });

    it('does nothing if the button is missing', () => {
      toggleBtn.remove();
      expect(() => displayer.bindToggleButton()).not.toThrow();
    });

    it('shows the container and creates the map on first open', () => {
      mapContainer.hidden = true;
      displayer.bindToggleButton();

      toggleBtn.click();

      expect(mapContainer.hidden).toBe(false);
      expect(internals(displayer)._map).not.toBeNull();
      // No position yet: no marker on the fallback center.
      expect(markerCount(mapContainer)).toBe(0);
      expect(buttonText()).toBe('Esconder mapa');
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    });

    it('hides the container and updates the label', () => {
      mapContainer.hidden = false;
      displayer.bindToggleButton();

      toggleBtn.click();

      expect(mapContainer.hidden).toBe(true);
      expect(buttonText()).toBe('Ver no Mapa');
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    });

    it('re-measures the existing map when reopened', () => {
      mapContainer.hidden = true;
      displayer.bindToggleButton();
      toggleBtn.click(); // open: creates the map
      const map = internals(displayer)._map!;
      const invalidateSize = jest.spyOn(map, 'invalidateSize');

      toggleBtn.click(); // close
      toggleBtn.click(); // reopen

      expect(internals(displayer)._map).toBe(map);
      expect(invalidateSize).toHaveBeenCalled();
    });

    it('does nothing if the map container is missing', () => {
      mapContainer.remove();
      displayer.bindToggleButton();
      expect(() => toggleBtn.click()).not.toThrow();
    });
  });
});
