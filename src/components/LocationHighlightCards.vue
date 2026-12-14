<script setup lang="ts">
import { useHighlightCards } from '../composables/useHighlightCards.js';

defineOptions({ name: 'LocationHighlightCards' });

const {
  municipio,
  bairro,
  bairroLabel,
  logradouro,
  logradouroBlinking,
  regiaoMetropolitana,
  referencePlace,
} = useHighlightCards();
</script>

<template>
  <section
    class="location-highlights grid grid-cols-1 !gap-3 md:!gap-6"
    :class="referencePlace ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3'"
    aria-label="Destaques de localização"
  >
    <div
      class="highlight-card glass-card relative p-6"
      role="region"
      aria-labelledby="municipio-label"
    >
      <span class="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-surface-raised border border-outline-variant text-xs font-semibold text-on-surface-variant flex items-center justify-center" aria-hidden="true">1</span>
      <div class="icon-tile hidden md:flex bg-gradient-to-br from-violet-500 to-violet-700 mb-5" aria-hidden="true">
        <i class="bi bi-buildings text-2xl leading-none"></i>
      </div>
      <span id="municipio-label" class="text-xs font-black text-outline uppercase tracking-widest">Município</span>
      <div
        id="regiao-metropolitana-value"
        class="text-sm text-outline font-medium mt-1"
        aria-live="polite"
      >{{ regiaoMetropolitana ?? '' }}</div>
      <p
        id="municipio-value"
        class="!text-xl !font-bold text-on-surface !mt-1 !mb-0 uppercase !leading-tight"
        aria-live="polite"
      >{{ municipio }}</p>
    </div>

    <div
      class="highlight-card glass-card relative p-6"
      role="region"
      aria-labelledby="bairro-label"
    >
      <span class="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-surface-raised border border-outline-variant text-xs font-semibold text-on-surface-variant flex items-center justify-center" aria-hidden="true">2</span>
      <div class="icon-tile hidden md:flex bg-gradient-to-br from-cyan-500 to-cyan-700 mb-5" aria-hidden="true">
        <i class="bi bi-signpost-split text-2xl leading-none"></i>
      </div>
      <span id="bairro-label" class="text-xs font-black text-outline uppercase tracking-widest">{{ bairroLabel }}</span>
      <p
        id="bairro-value"
        class="!text-xl !font-bold text-on-surface !mt-1 !mb-0 uppercase !leading-tight"
        aria-live="polite"
      >{{ bairro }}</p>
    </div>

    <div
      class="highlight-card glass-card relative p-6"
      :class="{ 'logradouro-blink': logradouroBlinking }"
      role="region"
      aria-labelledby="logradouro-label"
      data-testid="logradouro-card"
    >
      <span class="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-surface-raised border border-outline-variant text-xs font-semibold text-on-surface-variant flex items-center justify-center" aria-hidden="true">3</span>
      <div class="icon-tile hidden md:flex bg-gradient-to-br from-orange-500 to-orange-700 mb-5" aria-hidden="true">
        <i class="bi bi-geo-alt text-2xl leading-none"></i>
      </div>
      <span id="logradouro-label" class="text-xs font-black text-outline uppercase tracking-widest">Logradouro</span>
      <p
        id="logradouro-value"
        class="!text-xl !font-bold text-on-surface !mt-1 !mb-0 uppercase !leading-tight"
        aria-live="polite"
      >{{ logradouro }}</p>
    </div>

    <div
      v-if="referencePlace"
      class="highlight-card glass-card relative p-6"
      role="region"
      aria-labelledby="referencia-label"
    >
      <span class="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-surface-raised border border-outline-variant text-xs font-semibold text-on-surface-variant flex items-center justify-center" aria-hidden="true">4</span>
      <div class="icon-tile hidden md:flex bg-gradient-to-br from-emerald-500 to-emerald-700 mb-5" aria-hidden="true">
        <i class="bi bi-pin-map text-2xl leading-none"></i>
      </div>
      <span id="referencia-label" class="text-xs font-black text-outline uppercase tracking-widest">Referência</span>
      <p
        id="referencia-value"
        class="!text-xl !font-bold text-on-surface !mt-1 !mb-0 uppercase !leading-tight"
        aria-live="polite"
      >{{ referencePlace }}</p>
    </div>
  </section>
</template>

<style scoped>
/* Same timing as the legacy `card-blink` (highlight-cards.css): 0.6 s, the
   blink colour reached at 35 % and held until 65 %. The legacy keyframes paint
   a light gradient that flashes white on the dark MD3 theme, so this one only
   tints the card's own background. */
.logradouro-blink {
  animation: logradouro-blink 0.6s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes logradouro-blink {
  35%,
  65% {
    background-color: rgb(249 115 22 / 0.35);
    border-color: rgb(249 115 22 / 0.6);
  }
}

@media (prefers-reduced-motion: reduce) {
  .logradouro-blink {
    animation: none;
  }
}
</style>
