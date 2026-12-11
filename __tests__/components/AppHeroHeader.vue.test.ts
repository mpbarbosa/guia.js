/**
 * @jest-environment jsdom
 */
import { mount, VueWrapper } from '@vue/test-utils';
import AppHeroHeader from '../../src/components/AppHeroHeader.vue';

describe('AppHeroHeader.vue', () => {
  let wrapper: VueWrapper<any>;

  beforeEach(() => {
    wrapper = mount(AppHeroHeader);
  });

  afterEach(() => {
    wrapper.unmount();
  });

  it('renders the centered hero container', () => {
    const container = wrapper.get('div.hero-header');
    expect(container.classes()).toEqual(expect.arrayContaining(['text-center', 'space-y-6', 'shrink-0']));
  });

  it('is visually hidden on phones but stays accessible and in the DOM', () => {
    const container = wrapper.get('div.hero-header');
    // sr-only, not display:none: screen readers keep the page <h1> on phones.
    expect(container.classes()).toContain('max-md:sr-only');
    expect(container.classes()).not.toContain('hidden');
    // Legacy displayers write to these by id, so they must still be rendered.
    expect(wrapper.find('#header-location-text').exists()).toBe(true);
    expect(wrapper.find('#hero-regiao-metropolitana').exists()).toBe(true);
  });

  it('renders the main heading as a pill badge', () => {
    const h1 = wrapper.get('h1');
    expect(h1.text()).toBe('Onde estou?');
    expect(h1.classes()).toContain('pill-badge');
    expect(h1.classes()).toContain('!m-0');
  });

  it('renders the navigation icon with correct classes and aria-hidden', () => {
    const icon = wrapper.get('i.bi-cursor-fill');
    expect(icon.classes()).toContain('bi');
    expect(icon.classes()).toContain('shrink-0');
    expect(icon.attributes('aria-hidden')).toBe('true');
  });

  it('renders the location text h2 as gradient display text', () => {
    const h2 = wrapper.get('#header-location-text');
    expect(h2.text()).toBe('— · —');
    expect(h2.classes()).toContain('gradient-text');
    expect(h2.classes()).toContain('!font-bold');
    expect(h2.classes()).toContain('!m-0');
    expect(h2.attributes('aria-live')).toBe('polite');
    expect(h2.attributes('data-pending')).toBe('true');
  });

  it('renders the metropolitan region element empty and live', () => {
    const metro = wrapper.get('#hero-regiao-metropolitana');
    expect(metro.text()).toBe('');
    expect(metro.classes()).toContain('!m-0');
    expect(metro.attributes('aria-live')).toBe('polite');
  });

  it('keeps the icon and location text on one row', () => {
    const row = wrapper.get('div.flex.items-center.justify-center');
    expect(row.find('i.bi-cursor-fill').exists()).toBe(true);
    expect(row.find('#header-location-text').exists()).toBe(true);
  });

  it('renders the static lead paragraph', () => {
    expect(wrapper.get('p.hero-lead').text()).toContain('dados do IBGE');
  });

  it('survives a rerender after a legacy displayer removed its child', async () => {
    wrapper.get('#header-location-text').element.remove();

    // Force Vue to patch the component with the child gone from the DOM.
    wrapper.vm.$forceUpdate();
    await wrapper.vm.$nextTick();

    expect(wrapper.find('div.hero-header').exists()).toBe(true);
    expect(wrapper.find('#header-location-text').exists()).toBe(false);
    expect(wrapper.get('h1').text()).toBe('Onde estou?');
    expect(wrapper.find('#hero-regiao-metropolitana').exists()).toBe(true);
  });
});
