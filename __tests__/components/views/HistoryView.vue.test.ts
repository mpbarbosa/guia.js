/**
 * @jest-environment jsdom
 */
import { mount } from '@vue/test-utils';
import HistoryView from '../../../src/components/views/HistoryView.vue';
import { VERSION } from '../../../src/config/version.js';
import {
  VOICE_PREFERENCE_STORAGE_KEY,
  __resetVoicePreferenceForTests,
  isVoiceEnabled,
} from '../../../src/speech/voicePreference.js';
import { __resetNavigationHistoryForTests } from '../../../src/composables/useNavigationHistory.js';

describe('HistoryView.vue', () => {
  beforeEach(() => {
    localStorage.clear();
    __resetVoicePreferenceForTests();
    __resetNavigationHistoryForTests();
  });

  test('renders the preferences and empty history sections', () => {
    const wrapper = mount(HistoryView);

    expect(wrapper.text()).toContain('Preferências do App');
    expect(wrapper.text()).toContain('Histórico de Navegação');
    expect(wrapper.text()).toContain('Nenhum local visitado nesta sessão ainda');
  });

  test('renders both preference toggle buttons with correct initial state', () => {
    const wrapper = mount(HistoryView);
    const buttons = wrapper.findAll('button');

    expect(buttons[0].attributes('aria-label')).toBe('Desativar síntese de voz');
    expect(buttons[1].attributes('aria-label')).toBe('Ativar rastreamento de tempo');
  });

  test('toggles both preference buttons and updates aria labels', async () => {
    const wrapper = mount(HistoryView);
    const buttons = wrapper.findAll('button');

    await buttons[0].trigger('click');
    await buttons[1].trigger('click');

    expect(buttons[0].attributes('aria-label')).toBe('Ativar síntese de voz');
    expect(buttons[0].classes()).toContain('bg-outline-variant');
    expect(buttons[1].attributes('aria-label')).toBe('Desativar rastreamento de tempo');
    expect(buttons[1].classes()).toContain('bg-primary');
  });

  test('renders the current application version from config', () => {
    const wrapper = mount(HistoryView);

    expect(wrapper.text()).toContain(`Versão ${VERSION}`);
  });

  test('the voice switch is the real, persisted preference', async () => {
    const wrapper = mount(HistoryView);
    await wrapper.get('[data-testid="voice-toggle"]').trigger('click');

    expect(isVoiceEnabled()).toBe(false);
    expect(localStorage.getItem(VOICE_PREFERENCE_STORAGE_KEY)).toBe('false');

    // A fresh page load reads the stored choice.
    __resetVoicePreferenceForTests();
    const again = mount(HistoryView);
    expect(again.get('[data-testid="voice-toggle"]').attributes('aria-label')).toBe('Ativar síntese de voz');
  });
});
