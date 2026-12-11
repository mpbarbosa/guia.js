/**
 * @jest-environment jsdom
 */
import { mount } from '@vue/test-utils';
import AppFooter from '../../src/components/AppFooter.vue';

describe('AppFooter.vue', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('renders the link columns with in-app and external links', () => {
    const wrapper = mount(AppFooter);
    const headings = wrapper.findAll('h3').map((h) => h.text());

    expect(headings).toEqual(['Explorar', 'Dados', 'Fontes']);
    expect(wrapper.get('a[href="#/stats"]').text()).toBe('Estatísticas da cidade');
    const ibge = wrapper.get('a[href="https://cidades.ibge.gov.br"]');
    expect(ibge.attributes('target')).toBe('_blank');
    expect(ibge.attributes('rel')).toBe('noopener noreferrer');
    expect(wrapper.get('a[href="#/map"]').attributes('target')).toBeUndefined();
  });

  test('adopts the legacy footer (version badge) into the bottom bar', () => {
    const legacy = document.createElement('footer');
    legacy.className = 'app-footer';
    legacy.innerHTML = '<div class="app-version">v1</div>';
    document.body.appendChild(legacy);

    const wrapper = mount(AppFooter, { attachTo: document.body });
    const slot = wrapper.get('[data-testid="legacy-footer-slot"]');

    expect(slot.element.contains(legacy)).toBe(true);
    expect(legacy.parentElement).toBe(slot.element);
    wrapper.unmount();
  });
});
