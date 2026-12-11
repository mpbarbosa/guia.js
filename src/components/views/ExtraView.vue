<script setup lang="ts">
import SectionHeader from '../SectionHeader.vue';
import LocationSnapshotCard from '../LocationSnapshotCard.vue';

defineOptions({ name: 'ExtraView' });
</script>

<template>
  <section class="min-h-full space-y-10">
    <SectionHeader
      badge="Resumo"
      highlight="Extra"
      subtitle="Resumo salvo da sua localização e informações complementares."
    />

    <LocationSnapshotCard />
  </section>
</template>
