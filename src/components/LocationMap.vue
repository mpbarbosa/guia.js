<script setup lang="ts">
/**
 * LocationMap — small street-level map of the current location, shown on the
 * home page under the full address.
 */
import { useLocationMap } from '../composables/useLocationMap.js';

defineOptions({ name: 'LocationMap' });

const MAP_CONTAINER_ID = 'home-location-map';

const { hasLocation, mapError, readError, retry } = useLocationMap(MAP_CONTAINER_ID);
</script>

<template>
  <div class="flex flex-col gap-2 min-w-0">
    <span class="text-xs font-semibold uppercase tracking-widest text-outline">Mapa</span>

    <div
      v-show="hasLocation && !mapError"
      :id="MAP_CONTAINER_ID"
      data-testid="home-location-map"
      class="w-full h-56 sm:h-72 rounded-2xl overflow-hidden border border-outline-variant"
      role="region"
      aria-label="Mapa da localização atual"
    ></div>

    <div v-if="!hasLocation && readError" class="flex flex-wrap items-center gap-3 text-on-surface" role="alert">
      <span>Não foi possível carregar a última localização salva.</span>
      <button
        type="button"
        data-testid="location-map-retry"
        class="underline font-semibold"
        @click="retry"
      >
        Tentar novamente
      </button>
    </div>
    <span v-else-if="!hasLocation" class="text-on-surface">Aguardando localização...</span>
    <span v-else-if="mapError" class="text-on-surface">
      Mapa indisponível neste dispositivo.
      <a href="#/map" class="underline">Abrir o mapa completo</a>
    </span>
  </div>
</template>
