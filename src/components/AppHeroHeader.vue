<script setup lang="ts">
defineOptions({ name: 'AppHeroHeader' });
</script>

<template>
  <!--
    Visually hidden below md (phones): there it pushed the address cards
    below the fold on load. sr-only (not display:none) keeps the page's <h1>
    and lead in the accessibility tree, and keeps the elements in the DOM so
    HTMLHeaderDisplayer and HomeView's metro-region mirror keep writing to them.
  -->
  <div class="hero-header max-md:sr-only text-center space-y-6 shrink-0">
    <h1 class="pill-badge !m-0">
      <span class="w-1.5 h-1.5 rounded-full bg-violet-400" aria-hidden="true"></span>
      Onde estou?
    </h1>
    <div class="flex items-center justify-center gap-4">
      <i class="bi bi-cursor-fill text-[2rem] sm:text-[2.5rem] shrink-0 text-cyan-400" aria-hidden="true"></i>
      <h2
        id="header-location-text"
        class="gradient-text !text-4xl sm:!text-5xl lg:!text-6xl !font-bold !m-0 !leading-tight tracking-tight"
        aria-live="polite"
        data-pending="true"
      >— · —</h2>
    </div>
    <p
      id="hero-regiao-metropolitana"
      class="!text-base sm:!text-lg !m-0 text-on-surface-variant"
      aria-live="polite"
    ></p>
    <p class="hero-lead mx-auto max-w-2xl text-base sm:text-lg text-on-surface-variant/80 leading-relaxed">
      Município, bairro e rua em tempo real, com endereço padronizado e dados do IBGE sobre o lugar
      onde você está.
    </p>
  </div>
</template>

<style scoped>
#hero-regiao-metropolitana:empty {
  display: none;
}
</style>
