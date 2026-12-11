/**
 * Bridge between SpeechSynthesisManager (legacy layer) and the Vue shell for
 * the mobile speech lock.
 *
 * Mobile browsers refuse speech until the page has had a user gesture, so the
 * manager holds address announcements until the first tap. It reports that
 * here; the Vue `SpeechUnlockHint` component shows "Toque para ativar a voz"
 * while an announcement is waiting.
 *
 * @module speech/speechUnlockEvents
 */

/** Fired on `document` when an announcement is held because speech is locked. */
export const SPEECH_BLOCKED_EVENT = 'guia:speech-blocked';

/**
 * Fired on `document` when nothing waits for a gesture any more: a gesture
 * unlocked speech, or the manager holding the announcement was destroyed.
 */
export const SPEECH_UNLOCKED_EVENT = 'guia:speech-unlocked';

let waiting = false;

/**
 * Whether an announcement is currently waiting for a gesture. Lets a component
 * that mounts after the event fired still show the hint.
 *
 * @returns {boolean} True while speech is locked with something to say
 */
export function isSpeechWaitingForGesture(): boolean {
    return waiting;
}

function dispatch(type: string): void {
    if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function') {
        document.dispatchEvent(new Event(type));
    }
}

/** Records that an announcement is held and notifies listeners (once per lock). */
export function notifySpeechBlocked(): void {
    if (waiting) {
        return;
    }
    waiting = true;
    dispatch(SPEECH_BLOCKED_EVENT);
}

/** Records that speech is unlocked and notifies listeners. */
export function notifySpeechUnlocked(): void {
    const wasWaiting = waiting;
    waiting = false;
    if (wasWaiting) {
        dispatch(SPEECH_UNLOCKED_EVENT);
    }
}
