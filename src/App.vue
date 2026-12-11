<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import AppBar from './components/AppBar.vue';
import AppFooter from './components/AppFooter.vue';
import BottomNav from './components/BottomNav.vue';
import SpeechUnlockHint from './components/SpeechUnlockHint.vue';

/** Scroll container wrapping <main> and the footer (siblings, so the footer
 *  keeps its page-level contentinfo landmark). */
const scrollEl = ref<HTMLElement | null>(null);
const route = useRoute();

/** Routes that fill the viewport edge to edge (no content container). */
const isFullBleed = computed(() => route.name === 'map');

watch(
  () => route.path,
  () => { if (scrollEl.value) scrollEl.value.scrollTop = 0; },
);
</script>

<template>
  <div class="flex flex-col h-screen bg-surface text-on-surface overflow-hidden relative">
    <AppBar />
    <div ref="scrollEl" class="app-scroll flex-1 overflow-y-auto relative">
      <!-- Ambient glow behind the top of every page -->
      <div class="app-glow pointer-events-none absolute inset-x-0 top-0 h-[36rem]" aria-hidden="true"></div>

      <main
        class="relative"
        :class="isFullBleed
          ? 'h-full'
          : 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-10 lg:py-16'"
      >
        <RouterView />
      </main>

      <AppFooter />
    </div>
    <BottomNav class="lg:hidden" />
    <SpeechUnlockHint />
  </div>
</template>

<style>
.app-glow {
  background:
    radial-gradient(40rem 20rem at 15% 0%, rgb(139 92 246 / 0.18), transparent 70%),
    radial-gradient(36rem 18rem at 85% 5%, rgb(6 182 212 / 0.14), transparent 70%),
    radial-gradient(30rem 16rem at 50% 30%, rgb(249 115 22 / 0.06), transparent 70%);
}
</style>
