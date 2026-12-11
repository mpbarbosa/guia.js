/**
 * @jest-environment jsdom
 */
import { jest } from '@jest/globals';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import SpeechUnlockHint from '../../src/components/SpeechUnlockHint.vue';
import {
  SPEECH_BLOCKED_EVENT,
  SPEECH_UNLOCKED_EVENT,
  notifySpeechBlocked,
  notifySpeechUnlocked,
} from '../../src/speech/speechUnlockEvents';

const HINT = '[data-testid="speech-unlock-hint"]';

describe('SpeechUnlockHint.vue', () => {
  afterEach(() => {
    notifySpeechUnlocked();
  });

  test('is hidden while no announcement is waiting', () => {
    const wrapper = mount(SpeechUnlockHint);

    expect(wrapper.find(HINT).exists()).toBe(false);
    // The live region stays in the DOM so the message is announced when it appears.
    expect(wrapper.get('[role="status"]').attributes('aria-live')).toBe('polite');
    wrapper.unmount();
  });

  test('asks for a tap when speech is blocked and hides once it is unlocked', async () => {
    const wrapper = mount(SpeechUnlockHint);

    notifySpeechBlocked();
    await nextTick();
    expect(wrapper.get(HINT).text()).toBe('Toque para ativar a voz');

    notifySpeechUnlocked();
    await nextTick();
    expect(wrapper.find(HINT).exists()).toBe(false);
    wrapper.unmount();
  });

  test('shows the hint when mounted after the announcement was held', async () => {
    notifySpeechBlocked();

    const wrapper = mount(SpeechUnlockHint);
    await nextTick();

    expect(wrapper.find(HINT).exists()).toBe(true);
    wrapper.unmount();
  });

  test('tapping the hint hides it', async () => {
    notifySpeechBlocked();
    const wrapper = mount(SpeechUnlockHint);
    await nextTick();

    await wrapper.get(HINT).trigger('click');

    expect(wrapper.find(HINT).exists()).toBe(false);
    wrapper.unmount();
  });

  test('removes its document listeners on unmount', () => {
    const wrapper = mount(SpeechUnlockHint);
    const spy = jest.spyOn(document, 'removeEventListener');

    wrapper.unmount();

    const removed = spy.mock.calls.map(([type]) => type);
    expect(removed).toEqual(expect.arrayContaining([SPEECH_BLOCKED_EVENT, SPEECH_UNLOCKED_EVENT]));
    spy.mockRestore();
  });
});
