/**
 * @jest-environment jsdom
 */
import { jest } from '@jest/globals';

// Mock leaflet before any module imports — required for ESM mocking
const mockMap = {
  setView: jest.fn(() => mockMap),
  panTo: jest.fn(),
  invalidateSize: jest.fn(),
  on: jest.fn(),
  remove: jest.fn(),
};

// Use unstable_mockModule for ESM packages (jest.mock does not intercept ESM imports)
let mount: typeof import('@vue/test-utils')['mount'];
let MapView: typeof import('../../../src/components/views/MapView.vue')['default'];

beforeAll(async () => {
  const leafletMock = {
    map: jest.fn(() => mockMap),
    tileLayer: jest.fn(() => ({ addTo: jest.fn() })),
    marker: jest.fn(() => ({ setLatLng: jest.fn().mockReturnThis(), addTo: jest.fn().mockReturnThis() })),
    divIcon: jest.fn(() => ({})),
    control: { zoom: jest.fn(() => ({ addTo: jest.fn() })) },
  };
  await jest.unstable_mockModule('leaflet', () => ({
    __esModule: true,
    default: leafletMock,
    ...leafletMock,
  }));

  const testUtils = await import('@vue/test-utils');
  mount = testUtils.mount;

  const mod = await import('../../../src/components/views/MapView.vue');
  MapView = mod.default;
});

describe('MapView.vue', () => {
  test('renders the GPS control and address overlay', () => {
    const wrapper = mount(MapView, { attachTo: document.body });

    expect(wrapper.get('button[aria-label="Usar localização atual"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Localização Atual');
    expect(wrapper.text()).toContain('Usar localização atual');

    wrapper.unmount();
  });

  test('renders all category chips', () => {
    const wrapper = mount(MapView, { attachTo: document.body });
    const chipLabels = wrapper.findAll('[data-testid="map-category-chip"]').map((chip) => chip.text());

    expect(chipLabels).toEqual(['Restaurantes', 'Postos', 'Hospitais', 'Estacionamento']);

    wrapper.unmount();
  });
});
