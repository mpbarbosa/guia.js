<script setup lang="ts">
/**
 * "Toque para ativar a voz" pill.
 *
 * Phones refuse speech until the page has had a tap, so SpeechSynthesisManager
 * holds address announcements until then. While one is waiting this pill asks
 * for that tap. Any tap on the page unlocks speech (the manager listens on the
 * document), so tapping the pill itself works too; it hides once speech is
 * unlocked.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import {
  SPEECH_BLOCKED_EVENT,
  SPEECH_UNLOCKED_EVENT,
  isSpeechWaitingForGesture,
} from '../speech/speechUnlockEvents';

const visible = ref(false);

const show = () => { visible.value = true; };
const hide = () => { visible.value = false; };

onMounted(() => {
  visible.value = isSpeechWaitingForGesture();
  document.addEventListener(SPEECH_BLOCKED_EVENT, show);
  document.addEventListener(SPEECH_UNLOCKED_EVENT, hide);
});

onBeforeUnmount(() => {
  document.removeEventListener(SPEECH_BLOCKED_EVENT, show);
  document.removeEventListener(SPEECH_UNLOCKED_EVENT, hide);
});
</script>

<template>
  <div class="speech-unlock-hint-region" role="status" aria-live="polite">
    <Transition name="speech-unlock-hint">
      <button
        v-if="visible"
        type="button"
        class="speech-unlock-hint inline-flex items-center gap-2 rounded-full border border-primary/70 bg-surface-raised/95 backdrop-blur-xl px-4 py-2.5 text-sm font-medium text-on-surface shadow-lg shadow-black/40"
        data-testid="speech-unlock-hint"
        @click="hide"
      >
        <i class="bi bi-volume-up-fill text-primary text-base" aria-hidden="true"></i>
        <span>Toque para ativar a voz</span>
      </button>
    </Transition>
  </div>
</template>

<style>
/* Floats above the bottom nav on phones, near the bottom edge on desktop. */
.speech-unlock-hint-region {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(6.25rem + env(safe-area-inset-bottom, 0px));
  z-index: 40;
  pointer-events: none;
}

@media (min-width: 1024px) {
  .speech-unlock-hint-region {
    bottom: 2rem;
  }
}

.speech-unlock-hint {
  pointer-events: auto;
  white-space: nowrap;
}

.speech-unlock-hint-enter-active,
.speech-unlock-hint-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.speech-unlock-hint-enter-from,
.speech-unlock-hint-leave-to {
  opacity: 0;
  transform: translateY(0.5rem);
}

@media (prefers-reduced-motion: reduce) {
  .speech-unlock-hint-enter-active,
  .speech-unlock-hint-leave-active {
    transition: none;
  }
}
</style>
