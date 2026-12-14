<script setup lang="ts">
import SectionHeader from '../SectionHeader.vue';
import { ref, computed } from 'vue';
import StatCard from '../StatCard.vue';
import { useIBGECityStats } from '../../composables/useIBGECityStats.js';

defineOptions({ name: 'StatsView' });

const activeCategory = ref('Todos');
const categories = ['Todos', 'População', 'Território'];

const { stats, loading, error } = useIBGECityStats();

const hasFreshSidraPopulation = computed(() =>
  stats.value?.populationSource === 'sidra-fresh' && stats.value.population !== null
);

const populationFormatted = computed(() => {
  if (!hasFreshSidraPopulation.value) return '—';
  const pop = stats.value?.population;
  if (pop == null) return '—';
  return pop.toLocaleString('pt-BR');
});

const areaFormatted = computed(() => {
  const area = stats.value?.areaKm2;
  if (area == null) return '—';
  return area.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
});

const densityFormatted = computed(() => {
  if (!hasFreshSidraPopulation.value) return '—';
  const pop = stats.value?.population;
  const area = stats.value?.areaKm2;
  if (!pop || !area) return '—';
  return (pop / area).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
});

const cityLabel = computed(() => {
  if (!stats.value) return 'Aguardando localização...';
  return `${stats.value.name} — ${stats.value.uf}`;
});

const populationYear = computed(() => stats.value?.populationYear ?? '');
const showPopulationYear = computed(() => hasFreshSidraPopulation.value && Boolean(stats.value?.populationYear));
const populationUnavailable = computed(() => !loading.value && stats.value !== null && !hasFreshSidraPopulation.value);
const densityUnavailable = computed(() =>
  !loading.value && stats.value !== null && stats.value.areaKm2 !== null && !hasFreshSidraPopulation.value
);

const visibleCategories = computed(() => {
  const cat = activeCategory.value;
  return {
    population: cat === 'Todos' || cat === 'População',
    territory: cat === 'Todos' || cat === 'Território',
  };
});
</script>

<template>
  <div class="space-y-10 min-h-full">
    <SectionHeader
      badge="Estatísticas IBGE"
      title="Dados da"
      highlight="Cidade"
      subtitle="Estatísticas IBGE e indicadores municipais para crescimento urbano sustentável."
    />

    <!-- Error state -->
    <div
      v-if="error"
      class="bg-error-container border border-error/30 text-error rounded-3xl p-6 text-sm font-medium"
    >
      <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
      {{ error }}
    </div>

    <!-- Category filter pills -->
    <div class="flex gap-2 overflow-x-auto no-scrollbar sm:justify-center">
      <button
        v-for="cat in categories"
        :key="cat"
        class="whitespace-nowrap px-5 py-2.5 rounded-full text-xs font-bold transition-all"
        :class="activeCategory === cat
          ? 'bg-gradient-to-r from-cyan-500 to-cyan-600 text-white shadow-lg shadow-cyan-500/20'
          : 'bg-surface-variant text-on-surface-variant border border-outline-variant hover:text-on-surface'"
        @click="activeCategory = cat"
      >
        {{ cat }}
      </button>
    </div>

    <!-- City label -->
    <p class="text-sm font-semibold text-outline -mt-6 sm:text-center">{{ cityLabel }}</p>

    <!-- Stat cards -->
    <div class="grid gap-6 md:grid-cols-2">
      <!-- Population card -->
      <StatCard
        v-if="visibleCategories.population"
        icon="bi-people"
        category="População"
        title="Estimativa Populacional"
        :loading="loading"
        footnote="Fonte: IBGE SIDRA — Estimativas da população residente nos municípios brasileiros."
      >
        <template #badge>
          <span
            v-if="showPopulationYear"
            class="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border border-current/10 text-primary bg-primary/15"
          >
            {{ populationYear }}
          </span>
        </template>
        <template #value>
          <div v-if="populationUnavailable" class="space-y-2">
            <p class="text-lg font-black text-on-surface">Estimativa indisponível no momento</p>
            <p class="text-sm text-on-surface-variant font-medium">
              O valor atual da população deste município não pôde ser confirmado pela API SIDRA.
            </p>
          </div>
          <div v-else class="flex items-baseline gap-3">
            <p class="text-3xl font-black text-on-surface">{{ populationFormatted }}</p>
            <span class="text-xs font-bold text-outline uppercase">habitantes</span>
          </div>
        </template>
      </StatCard>

      <!-- Territory card -->
      <StatCard
        v-if="visibleCategories.territory"
        icon="bi-map"
        category="Território"
        title="Área e Densidade"
        :loading="loading"
        footnote="Fonte: IBGE Malhas Municipais — área territorial e densidade demográfica estimada."
      >
        <template #value>
          <div class="space-y-1">
            <div class="flex items-baseline gap-3">
              <p class="text-3xl font-black text-on-surface">{{ areaFormatted }}</p>
              <span class="text-xs font-bold text-outline uppercase">km²</span>
            </div>
            <p class="text-sm text-on-surface-variant font-medium">
              <template v-if="densityUnavailable">
                Densidade: <strong class="text-on-surface">indisponível</strong> sem estimativa SIDRA atual
              </template>
              <template v-else>
                Densidade: <strong class="text-on-surface">{{ densityFormatted }}</strong> hab/km²
              </template>
            </p>
          </div>
        </template>
      </StatCard>
    </div>

    <!-- IBGE reference card -->
    <div class="rounded-3xl p-6 sm:p-8 text-white space-y-4 border border-outline-variant bg-gradient-to-br from-violet-600/25 via-surface-raised to-cyan-600/20">
      <div class="flex items-start gap-4">
        <div class="p-3 bg-white/10 rounded-2xl shrink-0">
          <i class="bi bi-bar-chart-line text-2xl leading-none" aria-hidden="true"></i>
        </div>
        <div class="space-y-1">
          <span class="text-[10px] font-black uppercase tracking-[0.2em] opacity-60">Fonte de Dados</span>
          <h3 class="text-xl font-bold leading-tight">IBGE — Cidades</h3>
        </div>
      </div>
      <p class="text-sm opacity-80 leading-relaxed font-medium">
        Dados demográficos e territoriais obtidos diretamente das APIs do Instituto Brasileiro de
        Geografia e Estatística (Localidades, Malhas Municipais e SIDRA, estimativas da população residente).
      </p>
      <p class="text-xs opacity-70 leading-relaxed" data-testid="ibge-disclaimer">
        Este app não tem vínculo com o IBGE nem com o governo.
      </p>
    </div>
  </div>
</template>
