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

  function addLegacyFooter(): { legacy: HTMLElement; after: HTMLElement } {
    const legacy = document.createElement('footer');
    legacy.className = 'app-footer';
    legacy.setAttribute('role', 'contentinfo');
    legacy.innerHTML = '<div class="app-version">v1</div>';
    const after = document.createElement('div');
    after.id = 'after-footer';
    document.body.append(legacy, after);
    return { legacy, after };
  }

  test('adopts the legacy footer into the bottom bar without a nested landmark', () => {
    const { legacy } = addLegacyFooter();

    const wrapper = mount(AppFooter, { attachTo: document.body });
    const slot = wrapper.get('[data-testid="legacy-footer-slot"]');

    expect(legacy.parentElement).toBe(slot.element);
    expect(legacy.getAttribute('role')).toBe('none');
    // The adopted footer must not sit inside the Vue footer as a second contentinfo.
    expect(wrapper.element.querySelector('[role="contentinfo"]')).toBeNull();
    wrapper.unmount();
  });

  test('restores the legacy footer to its original position and role on unmount', () => {
    const { legacy, after } = addLegacyFooter();

    const wrapper = mount(AppFooter, { attachTo: document.body });
    wrapper.unmount();

    expect(legacy.parentElement).toBe(document.body);
    expect(legacy.nextElementSibling).toBe(after);
    expect(legacy.getAttribute('role')).toBe('contentinfo');

    // A later remount can adopt it again.
    const again = mount(AppFooter, { attachTo: document.body });
    expect(legacy.parentElement).toBe(again.get('[data-testid="legacy-footer-slot"]').element);
    again.unmount();
  });
});
