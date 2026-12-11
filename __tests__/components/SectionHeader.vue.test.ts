/**
 * @jest-environment jsdom
 */
import { mount } from '@vue/test-utils';
import SectionHeader from '../../src/components/SectionHeader.vue';

describe('SectionHeader.vue', () => {
  test('renders badge, title with gradient highlight, and subtitle', () => {
    const wrapper = mount(SectionHeader, {
      props: { badge: 'IBGE', title: 'Dados da', highlight: 'Cidade', subtitle: 'Sub' },
    });

    expect(wrapper.get('.pill-badge').text()).toBe('IBGE');
    expect(wrapper.get('h2').text()).toBe('Dados da Cidade');
    expect(wrapper.get('h2 .gradient-text').text()).toBe('Cidade');
    expect(wrapper.get('p').text()).toBe('Sub');
    expect(wrapper.get('header').classes()).toContain('text-center');
  });

  test('omits optional parts and supports left alignment', () => {
    const wrapper = mount(SectionHeader, { props: { highlight: 'Extra', align: 'left' } });

    expect(wrapper.find('.pill-badge').exists()).toBe(false);
    expect(wrapper.find('p').exists()).toBe(false);
    expect(wrapper.get('h2').text()).toBe('Extra');
    expect(wrapper.get('header').classes()).toContain('text-left');
  });
});
