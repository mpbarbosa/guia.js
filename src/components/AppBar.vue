<script setup lang="ts">
import { useRoute } from 'vue-router';
import { VERSION } from '../config/version.js';
import { NAV_ITEMS } from './navItems';

defineOptions({ name: 'AppBar' });

// useRoute() returns undefined when mounted without a router (unit tests).
const route = useRoute();
const isActive = (path: string): boolean => route?.path === path;
</script>

<template>
  <header
    class="bg-surface-raised/95 backdrop-blur-xl border-b border-outline-variant shadow-lg shadow-black/10 sticky top-0 z-50 shrink-0"
    role="banner"
  >
    <div class="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 h-[4.5rem] flex items-center justify-between gap-6">
      <!-- Brand -->
      <a href="#/" class="flex items-center gap-3 no-underline shrink-0" aria-label="Guia JS — início">
        <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-500/20">
          <i class="bi bi-compass-fill text-white text-[1.15rem] leading-none" aria-hidden="true"></i>
        </div>
        <div class="flex flex-col gap-0.5">
          <span class="text-xl font-bold text-on-surface tracking-tight leading-none">Guia JS</span>
          <span
            class="inline-flex w-fit items-center rounded-full bg-primary/15 px-2 py-0.5 text-[0.65rem] font-semibold tracking-wide text-primary"
            aria-label="Versão do aplicativo"
          >
            v{{ VERSION }}
          </span>
        </div>
      </a>

      <!-- Desktop navigation (bottom nav takes over below lg) -->
      <nav class="hidden lg:flex items-center gap-1" aria-label="Navegação principal (desktop)">
        <a
          v-for="item in NAV_ITEMS"
          :key="item.name"
          :href="`#${item.path}`"
          class="px-3 py-2 rounded-full text-sm font-medium no-underline transition-colors"
          :class="isActive(item.path)
            ? 'text-on-surface bg-white/10'
            : 'text-on-surface-variant hover:text-on-surface hover:bg-white/5'"
          :aria-current="isActive(item.path) ? 'page' : undefined"
        >{{ item.label }}</a>
      </nav>

      <!-- Actions -->
      <div class="flex items-center gap-2 shrink-0">
        <button class="p-2 rounded-full hover:bg-white/10 transition-colors" aria-label="Notificações">
          <i class="bi bi-bell text-on-surface-variant text-xl leading-none" aria-hidden="true"></i>
        </button>
        <a href="#/map" class="btn-cta hidden sm:inline-flex text-sm no-underline">
          <i class="bi bi-map" aria-hidden="true"></i>
          Ver mapa
        </a>
        <div class="w-9 h-9 rounded-full overflow-hidden border-2 border-primary/40 shrink-0">
          <img
            src="https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?q=80&w=100&auto=format&fit=crop"
            alt="Usuário"
            class="w-full h-full object-cover"
          />
        </div>
      </div>
    </div>
  </header>
</template>
