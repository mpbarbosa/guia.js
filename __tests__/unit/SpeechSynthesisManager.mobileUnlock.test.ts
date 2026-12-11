/**
 * @jest-environment jsdom
 */
/**
 * Mobile speech unlock for SpeechSynthesisManager.
 *
 * iOS Safari and Chrome Android refuse speechSynthesis.speak() until the page
 * has had a user gesture, and address announcements come from geolocation
 * callbacks, never from a gesture. These tests pin down that announcements are
 * kept while speech is locked and spoken after the first tap.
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

function setUserActivation(value: { hasBeenActive: boolean } | undefined) {
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value });
}

function spokenTexts(synth: ReturnType<typeof createSynth>): string[] {
    return synth.speak.mock.calls.map(([u]) => (u as FakeUtterance).text);
}

describe('SpeechSynthesisManager mobile unlock', () => {
    let synth: ReturnType<typeof createSynth>;
    let manager: InstanceType<typeof SpeechSynthesisManager> | null;

    beforeEach(() => {
        synth = createSynth();
        (window as any).speechSynthesis = synth;
        manager = null;
    });

    afterEach(() => {
        manager?.destroy();
        setUserActivation(undefined);
        jest.restoreAllMocks();
    });

    describe('before any user gesture (navigator.userActivation.hasBeenActive === false)', () => {
        beforeEach(() => setUserActivation({ hasBeenActive: false }));

        test('keeps the announcement queued instead of calling speak()', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3);

            expect(manager.speechUnlocked).toBe(false);
            expect(synth.speak).not.toHaveBeenCalled();
            expect(manager.getQueueSize()).toBe(1);
            expect(manager.isCurrentlySpeaking).toBe(false);
        });

        test.each(['touchend', 'click', 'keydown'])('a %s on the page primes speech and speaks the queued address', (type) => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3);

            document.dispatchEvent(new Event(type));

            const [primer, address] = synth.speak.mock.calls.map(([u]) => u as FakeUtterance);
            expect(primer.volume).toBe(0);
            expect(primer.text.trim()).toBe('');
            expect(address.text).toBe('Você está em Curitiba');
            expect(manager.speechUnlocked).toBe(true);
            expect(manager.getQueueSize()).toBe(0);
        });

        test('primes only once: later taps do not speak again', () => {
            manager = new SpeechSynthesisManager();
            document.dispatchEvent(new Event('touchend'));
            document.dispatchEvent(new Event('touchend'));

            expect(synth.speak).toHaveBeenCalledTimes(1);
        });

        test('announcements after the unlock are spoken right away', () => {
            manager = new SpeechSynthesisManager();
            document.dispatchEvent(new Event('click'));
            manager.speak('Bairro Centro', 2);

            expect(spokenTexts(synth)).toEqual([' ', 'Bairro Centro']);
        });

        test('re-announces the latest held address when it expired before the tap', () => {
            manager = new SpeechSynthesisManager();
            const t0 = Date.now();
            manager.speak('Você está em Curitiba', 2.5);

            jest.spyOn(Date, 'now').mockReturnValue(t0 + 120_000);
            expect(manager.getQueueSize()).toBe(0); // expired from the 30 s queue

            document.dispatchEvent(new Event('touchend'));

            expect(spokenTexts(synth)).toEqual([' ', 'Você está em Curitiba']);
        });

        test('starts speaking once the browser reports a gesture it saw first', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Rua XV de Novembro', 1);
            expect(synth.speak).not.toHaveBeenCalled();

            setUserActivation({ hasBeenActive: true });
            manager.speak('Bairro Centro', 2);

            expect(spokenTexts(synth)).toEqual(['Bairro Centro']);
            expect(manager.getQueueSize()).toBe(1);
        });

        test('destroy() removes the gesture listeners', () => {
            manager = new SpeechSynthesisManager();
            manager.destroy();
            manager = null;

            document.dispatchEvent(new Event('click'));

            expect(synth.speak).not.toHaveBeenCalled();
        });
    });

    describe('browser refuses an utterance (no User Activation API)', () => {
        test('a not-allowed error keeps the item and retries it on the next tap', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3);
            const refused = synth.speak.mock.calls[0][0] as FakeUtterance;

            refused.onerror!({ error: 'not-allowed' });

            expect(manager.speechUnlocked).toBe(false);
            expect(manager.isCurrentlySpeaking).toBe(false);
            expect(manager.getQueueSize()).toBe(1);

            document.dispatchEvent(new Event('touchend'));

            expect(spokenTexts(synth)).toEqual(['Você está em Curitiba', ' ', 'Você está em Curitiba']);
        });

        test('other speech errors still drop the item as before', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3);
            (synth.speak.mock.calls[0][0] as FakeUtterance).onerror!({ error: 'synthesis-failed' });

            expect(manager.speechUnlocked).toBe(true);
            expect(manager.getQueueSize()).toBe(0);
        });

        test('the first tap recovers an utterance the browser silently dropped (iOS)', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3); // no onend/onerror ever fires
            manager.speak('Bairro Centro', 2);
            expect(manager.isCurrentlySpeaking).toBe(true);

            document.dispatchEvent(new Event('touchend'));

            expect(synth.cancel).toHaveBeenCalled();
            expect(spokenTexts(synth)).toEqual(['Você está em Curitiba', ' ', 'Bairro Centro']);
        });

        test('does not cancel speech that is really playing', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3);
            synth.speaking = true;

            document.dispatchEvent(new Event('click'));

            expect(synth.cancel).not.toHaveBeenCalled();
        });

        test('speaks immediately, as before, when the API is absent', () => {
            manager = new SpeechSynthesisManager();
            manager.speak('Você está em Curitiba', 3);

            expect(manager.speechUnlocked).toBe(true);
            expect(spokenTexts(synth)).toEqual(['Você está em Curitiba']);
        });
    });
});
