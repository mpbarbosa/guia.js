<script setup lang="ts">
import { useLocationSnapshot } from '../composables/useLocationSnapshot.js';

defineOptions({ name: 'LocationSnapshotCard' });

const { coordinates, enderecoPadronizado, sidraLabel } = useLocationSnapshot();
</script>

<template>
  <section
    class="glass-card p-6 grid gap-4 sm:grid-cols-3 text-sm text-on-surface-variant"
    aria-label="Informações de localização"
  >
    <div class="flex flex-col gap-1 min-w-0">
      <span class="text-xs font-semibold uppercase tracking-widest text-outline">Endereço</span>
      <span id="endereco-padronizado-display" class="text-on-surface break-words" aria-live="polite">{{ enderecoPadronizado }}</span>
    </div>

    <div class="flex flex-col gap-1 min-w-0">
      <span class="text-xs font-semibold uppercase tracking-widest text-outline">Coordenadas</span>
      <span id="lat-long-display" class="text-on-surface break-words" aria-live="polite">{{ coordinates }}</span>
    </div>

    <span id="reference-place-display" class="sr-only !absolute" aria-live="polite"></span>

    <div class="flex flex-col gap-1 min-w-0">
      <span class="text-xs font-semibold uppercase tracking-widest text-outline">Dados IBGE</span>
      <span id="dadosSidra" class="text-on-surface break-words" aria-live="polite">{{ sidraLabel }}</span>
    </div>
  </section>
</template>

