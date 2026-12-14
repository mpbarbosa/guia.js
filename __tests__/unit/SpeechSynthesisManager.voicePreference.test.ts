/**
 * @jest-environment jsdom
 */
/**
 * The "Síntese de Voz" switch (History view) is a real, persisted preference:
 * when it is off, SpeechSynthesisManager neither queues nor plays anything,
 * and switching it off mid-announcement drops what was still queued.
 */

import { jest } from '@jest/globals';

class FakeUtterance {
    text: string;
    voice: unknown = null;
    rate = 1;
    pitch = 1;
    volume = 1;
    onend: (() => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    constructor(text: string) {
        this.text = text;
    }
}
(globalThis as any).SpeechSynthesisUtterance = FakeUtterance;

function createSynth() {
    return {
        speak: jest.fn(),
        cancel: jest.fn(),
        pause: jest.fn(),
        resume: jest.fn(),
        getVoices: jest.fn(() => []),
        speaking: false,
        pending: false,
        paused: false,
        onvoiceschanged: null,
    };
}

const SpeechSynthesisManager = (await import('../../src/speech/SpeechSynthesisManager.js')).default;
const {
    VOICE_PREFERENCE_STORAGE_KEY,
    isVoiceEnabled,
    setVoiceEnabled,
    onVoicePreferenceChange,
    __resetVoicePreferenceForTests,
} = await import('../../src/speech/voicePreference.js');
const { isSpeechWaitingForGesture } = await import('../../src/speech/speechUnlockEvents.js');

function setUserActivation(value: { hasBeenActive: boolean } | undefined) {
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value });
}

function spokenTexts(synth: ReturnType<typeof createSynth>): string[] {
    return synth.speak.mock.calls.map(([u]) => (u as FakeUtterance).text);
}

describe('voice preference', () => {
    let synth: ReturnType<typeof createSynth>;
    let manager: InstanceType<typeof SpeechSynthesisManager> | null;

    beforeEach(() => {
        localStorage.clear();
        __resetVoicePreferenceForTests();
        synth = createSynth();
        (window as any).speechSynthesis = synth;
        setUserActivation({ hasBeenActive: true });
        manager = null;
    });

    afterEach(() => {
        manager?.destroy();
        setUserActivation(undefined);
        localStorage.clear();
        __resetVoicePreferenceForTests();
        jest.restoreAllMocks();
    });

    test('defaults to on', () => {
        expect(isVoiceEnabled()).toBe(true);
    });

    test('reads a stored "false" on load and persists changes', () => {
        localStorage.setItem(VOICE_PREFERENCE_STORAGE_KEY, 'false');
        __resetVoicePreferenceForTests();
        expect(isVoiceEnabled()).toBe(false);

        setVoiceEnabled(true);
        expect(localStorage.getItem(VOICE_PREFERENCE_STORAGE_KEY)).toBe('true');
    });

    test('notifies listeners and stops notifying after unsubscribe', () => {
        const seen: boolean[] = [];
        const off = onVoicePreferenceChange((v) => seen.push(v));
        setVoiceEnabled(false);
        setVoiceEnabled(false); // no change, no notification
        off();
        setVoiceEnabled(true);
        expect(seen).toEqual([false]);
    });

    test('speaks normally while the preference is on', () => {
        manager = new SpeechSynthesisManager();
        manager.speak('Você está em Curitiba', 3);
        expect(spokenTexts(synth)).toEqual(['Você está em Curitiba']);
    });

    test('drops requests while the preference is off', () => {
        setVoiceEnabled(false);
        manager = new SpeechSynthesisManager();
        manager.speak('Você está em Curitiba', 3);

        expect(synth.speak).not.toHaveBeenCalled();
        expect(manager.getQueueSize()).toBe(0);
    });

    test('switching off cancels the current utterance and discards the queue', () => {
        manager = new SpeechSynthesisManager();
        manager.speak('Primeira', 1);
        manager.speak('Segunda', 1);
        expect(spokenTexts(synth)).toEqual(['Primeira']);
        expect(manager.getQueueSize()).toBe(1);

        setVoiceEnabled(false);
        expect(synth.cancel).toHaveBeenCalled();

        // The browser ends the cancelled utterance; the queue must not go on.
        const current = synth.speak.mock.calls[0][0] as FakeUtterance;
        current.onend?.();

        expect(spokenTexts(synth)).toEqual(['Primeira']);
        expect(manager.getQueueSize()).toBe(0);
    });

    test('does not show the "tap to enable voice" hint while the voice is off', () => {
        setUserActivation({ hasBeenActive: false });
        setVoiceEnabled(false);
        manager = new SpeechSynthesisManager();
        manager.speak('Você está em Curitiba', 3);
        expect(isSpeechWaitingForGesture()).toBe(false);
    });
});
