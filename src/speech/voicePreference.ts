/**
 * voicePreference — the user's "Síntese de Voz" on/off choice.
 *
 * Persisted in localStorage so it survives reloads, and read by
 * SpeechSynthesisManager before it queues or plays anything. Defaults to on.
 * Mirrors the Android port (ondeestou `AddressSpeechViewModel`, preference
 * `voice_enabled`): turning it off stops the current utterance and drops the
 * queue, while the last announcement text keeps being shown on screen.
 *
 * @module speech/voicePreference
 */

export const VOICE_PREFERENCE_STORAGE_KEY = 'guia-turistico-voice-enabled';

type VoicePreferenceListener = (enabled: boolean) => void;

const listeners = new Set<VoicePreferenceListener>();

function readStored(): boolean {
  try {
    const raw = globalThis.localStorage?.getItem(VOICE_PREFERENCE_STORAGE_KEY);
    return raw === null || raw === undefined ? true : raw !== 'false';
  } catch {
    return true;
  }
}

let enabled = readStored();

/** Whether announcements may be spoken. */
export function isVoiceEnabled(): boolean {
  return enabled;
}

/**
 * Turns voice announcements on or off and persists the choice.
 * Turning it off cancels whatever the browser is saying right now.
 */
export function setVoiceEnabled(value: boolean): void {
  if (value === enabled) return;
  enabled = value;
  try {
    globalThis.localStorage?.setItem(VOICE_PREFERENCE_STORAGE_KEY, String(value));
  } catch {
    // Storage may be unavailable (private mode, quota); keep the in-memory value.
  }
  if (!value) {
    try {
      globalThis.speechSynthesis?.cancel();
    } catch {
      // No Web Speech API: nothing to cancel.
    }
  }
  listeners.forEach((listener) => listener(value));
}

/** Subscribes to changes; returns an unsubscribe function. */
export function onVoicePreferenceChange(listener: VoicePreferenceListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper: re-reads storage and drops listeners. */
export function __resetVoicePreferenceForTests(): void {
  listeners.clear();
  enabled = readStored();
}
