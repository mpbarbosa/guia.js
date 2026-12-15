/**
 * @jest-environment jsdom
 */
import { jest } from '@jest/globals';
import { nextTick } from 'vue';
import { mount, VueWrapper } from '@vue/test-utils';
import LocationHighlightCards from '../../src/components/LocationHighlightCards.vue';
import locationSnapshotRepository from '../../src/services/LocationSnapshotRepository';
import type { CachedLocationSnapshot } from '../../src/services/OfflineCacheService.js';

let _listener: ((snapshot: CachedLocationSnapshot | null) => void) | null = null;

function emitSnapshot(address: Partial<NonNullable<CachedLocationSnapshot['address']>>): void {
  _listener?.({
    latitude: 0,
    longitude: 0,
    timestamp: 0,
    address: { displayText: '', ...address },
  });
}

describe('LocationHighlightCards.vue', () => {
  let wrapper: VueWrapper<any>;

  beforeEach(() => {
    _listener = null;
    jest.spyOn(locationSnapshotRepository, 'getLatestLocationSnapshot').mockResolvedValue(null);
    jest.spyOn(locationSnapshotRepository, 'subscribe').mockImplementation((callback) => {
      _listener = callback;
      return jest.fn();
    });
    wrapper = mount(LocationHighlightCards);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    wrapper.unmount();
  });

  it('renders the section with correct classes and aria-label', () => {
    const section = wrapper.get('section.location-highlights');
    expect(section.exists()).toBe(true);
    // grid-cols-1 matters: legacy `.location-highlights { justify-content: center }`
    // otherwise shrinks the single mobile column to its content width.
    expect(section.classes()).toEqual(expect.arrayContaining(['grid', 'grid-cols-1', 'md:grid-cols-3']));
    // Important variants: the legacy @media (max-width: 640px) rule sets gap: 16px.
    expect(section.classes()).toEqual(expect.arrayContaining(['!gap-3', 'md:!gap-6']));
    // Decorative icon tiles are desktop-only so the address fits on a phone screen.
    for (const tile of section.findAll('.icon-tile')) {
      expect(tile.classes()).toEqual(expect.arrayContaining(['hidden', 'md:flex']));
    }
    expect(section.attributes('aria-label')).toBe('Destaques de localização');
  });

  it('renders three highlight cards with correct roles and aria-labelledby', () => {
    const cards = wrapper.findAll('div.highlight-card');
    expect(cards.length).toBe(3);

    expect(cards[0].attributes('role')).toBe('region');
    expect(cards[0].attributes('aria-labelledby')).toBe('municipio-label');
    expect(cards[1].attributes('role')).toBe('region');
    expect(cards[1].attributes('aria-labelledby')).toBe('bairro-label');
    expect(cards[2].attributes('role')).toBe('region');
    expect(cards[2].attributes('aria-labelledby')).toBe('logradouro-label');
  });

  it('renders the "Município" card with correct labels and values', () => {
    const municipioLabel = wrapper.get('#municipio-label');
    expect(municipioLabel.text()).toBe('Município');
    expect(municipioLabel.classes()).toContain('text-xs');
    expect(municipioLabel.classes()).toContain('font-black');
    expect(municipioLabel.classes()).toContain('text-outline');
    expect(municipioLabel.classes()).toContain('uppercase');
    expect(municipioLabel.classes()).toContain('tracking-widest');

    const regiaoValue = wrapper.get('#regiao-metropolitana-value');
    expect(regiaoValue.exists()).toBe(true);
    expect(regiaoValue.classes()).toContain('text-sm');
    expect(regiaoValue.classes()).toContain('text-outline');
    expect(regiaoValue.classes()).toContain('font-medium');
    expect(regiaoValue.classes()).toContain('mt-1');
    expect(regiaoValue.text()).toBe('');

    const municipioValue = wrapper.get('#municipio-value');
    expect(municipioValue.text()).toBe('—');
    expect(municipioValue.classes()).toContain('!text-xl');
    expect(municipioValue.classes()).toContain('!font-bold');
    expect(municipioValue.classes()).toContain('text-on-surface');
    expect(municipioValue.classes()).toContain('!mt-1');
    expect(municipioValue.classes()).toContain('!mb-0');
    expect(municipioValue.attributes('aria-live')).toBe('polite');
  });

  it('renders the "Bairro" card with correct labels and values', () => {
    const bairroLabel = wrapper.get('#bairro-label');
    expect(bairroLabel.text()).toBe('Bairro');
    expect(bairroLabel.classes()).toContain('text-xs');
    expect(bairroLabel.classes()).toContain('font-black');
    expect(bairroLabel.classes()).toContain('text-outline');
    expect(bairroLabel.classes()).toContain('uppercase');
    expect(bairroLabel.classes()).toContain('tracking-widest');

    const bairroValue = wrapper.get('#bairro-value');
    expect(bairroValue.text()).toBe('—');
    expect(bairroValue.classes()).toContain('!text-xl');
    expect(bairroValue.classes()).toContain('!font-bold');
    expect(bairroValue.classes()).toContain('text-on-surface');
    expect(bairroValue.classes()).toContain('!mt-1');
    expect(bairroValue.classes()).toContain('!mb-0');
    expect(bairroValue.attributes('aria-live')).toBe('polite');
  });

  it('switches the locality card label to "Distrito" when distrito is present', async () => {
    emitSnapshot({
      distrito: 'Milho Verde',
      municipio: 'Serro',
      logradouro: 'Estrada Real',
    });

    await nextTick();

    expect(wrapper.get('#bairro-label').text()).toBe('Distrito');
    expect(wrapper.get('#bairro-value').text()).toBe('MILHO VERDE');
  });

  it('does not render the reference-place card when there is no reference place', () => {
    expect(wrapper.find('#referencia-label').exists()).toBe(false);
    expect(wrapper.findAll('div.highlight-card').length).toBe(3);
  });

  it('adds a fourth "Referência" card for a reference place and keeps the logradouro', async () => {
    emitSnapshot({
      municipio: 'São Paulo',
      bairro: 'Belenzinho',
      logradouro: 'Rua Júlio de Castilhos',
      referencePlaceName: 'Sou Ice Belenzinho',
    });
    await nextTick();

    const cards = wrapper.findAll('div.highlight-card');
    expect(cards.length).toBe(4);
    expect(cards[3].attributes('role')).toBe('region');
    expect(cards[3].attributes('aria-labelledby')).toBe('referencia-label');
    expect(wrapper.get('#referencia-label').text()).toBe('Referência');
    expect(wrapper.get('#referencia-value').text()).toBe('SOU ICE BELENZINHO');
    expect(wrapper.get('#logradouro-value').text()).toBe('RUA JÚLIO DE CASTILHOS');

    const section = wrapper.get('section.location-highlights');
    expect(section.classes()).toEqual(expect.arrayContaining(['md:grid-cols-2', 'xl:grid-cols-4']));
    expect(section.classes()).not.toContain('md:grid-cols-3');
  });

  it('renders the "Logradouro" card with correct labels and values', () => {
    const logradouroLabel = wrapper.get('#logradouro-label');
    expect(logradouroLabel.text()).toBe('Logradouro');
    expect(logradouroLabel.classes()).toContain('text-xs');
    expect(logradouroLabel.classes()).toContain('font-black');
    expect(logradouroLabel.classes()).toContain('text-outline');
    expect(logradouroLabel.classes()).toContain('uppercase');
    expect(logradouroLabel.classes()).toContain('tracking-widest');

    const logradouroValue = wrapper.get('#logradouro-value');
    expect(logradouroValue.text()).toBe('—');
    expect(logradouroValue.classes()).toContain('!text-xl');
    expect(logradouroValue.classes()).toContain('!font-bold');
    expect(logradouroValue.classes()).toContain('text-on-surface');
    expect(logradouroValue.classes()).toContain('!mt-1');
    expect(logradouroValue.classes()).toContain('!mb-0');
    expect(logradouroValue.attributes('aria-live')).toBe('polite');
  });

  it('renders all highlight cards even if DOM is manipulated', async () => {
    // Remove one card and re-render
    const card = wrapper.find('div.highlight-card');
    card.element.remove();
    await wrapper.vm.$nextTick();
    // The section should still exist
    expect(wrapper.get('section.location-highlights').exists()).toBe(true);
  });

  describe('Logradouro blink', () => {
    const card = () => wrapper.get('[data-testid="logradouro-card"]');
    // The watcher restarts the animation across a tick, then Vue re-renders.
    const settle = async () => {
      for (let i = 0; i < 4; i++) await nextTick();
    };

    it('does not blink on the first address', async () => {
      emitSnapshot({ logradouro: 'Rua A', municipio: 'Recife' });
      await settle();
      expect(card().classes()).not.toContain('logradouro-blink');
    });

    it('blinks when the street shown changes, and stops after 600 ms', async () => {
      jest.useFakeTimers();
      try {
        emitSnapshot({ logradouro: 'Rua A', municipio: 'Recife' });
        await nextTick();
        emitSnapshot({ logradouro: 'Rua B', municipio: 'Recife' });
        await settle();
        expect(card().classes()).toContain('logradouro-blink');

        jest.advanceTimersByTime(600);
        await settle();
        expect(card().classes()).not.toContain('logradouro-blink');
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not blink when only other fields change', async () => {
      emitSnapshot({ logradouro: 'Rua A', bairro: 'Boa Viagem', municipio: 'Recife' });
      await nextTick();
      emitSnapshot({ logradouro: 'Rua A', bairro: 'Pina', municipio: 'Recife' });
      await settle();
      expect(card().classes()).not.toContain('logradouro-blink');
    });

    it('blinks when leaving a named street for an unnamed road', async () => {
      emitSnapshot({ logradouro: 'Rua A', municipio: 'Recife' });
      await nextTick();
      emitSnapshot({ logradouro: undefined, municipio: 'Recife' });
      await settle();
      expect(card().classes()).toContain('logradouro-blink');
    });
  });
});
