<script setup lang="ts">
import { useRoute } from 'vue-router';
import { NAV_ITEMS } from './navItems';

const route = useRoute();
const tabs = NAV_ITEMS;
</script>

<template>
  <nav
    class="bg-surface-raised/95 backdrop-blur-xl border-t border-outline-variant px-1 sm:px-2 py-2 flex items-center justify-around shrink-0"
    role="navigation"
    aria-label="Navegação principal"
  >
    <a
      v-for="tab in tabs"
      :key="tab.name"
      :href="`#${tab.path}`"
      class="flex flex-col items-center gap-1 transition-all duration-300 relative px-0.5 sm:px-1.5 py-1.5 min-w-0 rounded-2xl no-underline"
      :class="route.path === tab.path ? 'bg-primary/5' : ''"
      :aria-current="route.path === tab.path ? 'page' : undefined"
      :aria-label="tab.label"
    >
      <!-- Active indicator dot -->
      <span
        v-if="route.path === tab.path"
        class="absolute -top-1 w-1.5 h-1.5 bg-accent rounded-full"
        aria-hidden="true"
      />
      <!-- Icon wrapper -->
      <div
        class="p-1.5 rounded-xl transition-all duration-300"
        :class="route.path === tab.path
          ? 'bg-gradient-to-br from-violet-500 to-cyan-500 text-white'
          : 'text-on-surface-variant'"
      >
        <i
          class="bi text-xl leading-none block"
          :class="route.path === tab.path ? tab.activeIcon : tab.icon"
          aria-hidden="true"
        ></i>
      </div>
      <!-- Label -->
      <span
        class="text-[9px] sm:text-[10px] font-bold sm:tracking-wide uppercase leading-tight"
        :class="route.path === tab.path
          ? 'text-on-surface'
          : 'text-on-surface-variant opacity-70'"
      >{{ tab.label }}</span>
    </a>
  </nav>
</template>
