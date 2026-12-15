import { ref, onUnmounted } from 'vue';
import {
  isVoiceEnabled,
  setVoiceEnabled,
  onVoicePreferenceChange,
} from '../speech/voicePreference.js';

/**
 * Reactive bridge to the persisted "Síntese de Voz" preference.
 * Every component using it sees the same value.
 */
export function useVoicePreference() {
  const voiceEnabled = ref(isVoiceEnabled());
  const unsubscribe = onVoicePreferenceChange((value) => {
    voiceEnabled.value = value;
  });
  onUnmounted(unsubscribe);

  function setVoice(value: boolean): void {
    setVoiceEnabled(value);
    voiceEnabled.value = isVoiceEnabled();
  }

  return { voiceEnabled, setVoice };
}
