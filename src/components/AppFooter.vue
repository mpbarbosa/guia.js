<script setup lang="ts">
/**
 * Site footer: brand blurb, link columns and a bottom bar.
 *
 * The legacy `<footer class="app-footer">` in index.html (version badge with
 * build stamp, LBS provider indicator, version modal) is owned by app.ts and
 * version-display-manager. On mount it is moved — not cloned — into the
 * bottom bar so its listeners keep working and it becomes reachable. While
 * adopted, its explicit role="contentinfo" is neutralised so it does not
 * nest a second contentinfo landmark inside this footer. On unmount it is
 * put back where it was, with its original role.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';

defineOptions({ name: 'AppFooter' });

const legacySlot = ref<HTMLElement | null>(null);
const year = new Date().getFullYear();

const columns = [
  {
    title: 'Explorar',
    links: [
      { label: 'Onde estou', href: '#/' },
      { label: 'Mapa', href: '#/map' },
      { label: 'Conversor de coordenadas', href: '#/converter' },
    ],
  },
  {
    title: 'Dados',
    links: [
      { label: 'Estatísticas da cidade', href: '#/stats' },
      { label: 'Monitor', href: '#/monitor' },
      { label: 'Histórico', href: '#/history' },
      { label: 'Extra', href: '#/extra' },
    ],
  },
  {
    title: 'Fontes',
    links: [
      { label: 'OpenStreetMap', href: 'https://www.openstreetmap.org', external: true },
      { label: 'IBGE Cidades', href: 'https://cidades.ibge.gov.br', external: true },
      { label: 'SIDRA', href: 'https://sidra.ibge.gov.br', external: true },
    ],
  },
] as const;

interface AdoptedFooter {
  el: HTMLElement;
  parent: Node;
  nextSibling: Node | null;
  role: string | null;
}

let adopted: AdoptedFooter | null = null;

onMounted(() => {
  const legacy = document.querySelector<HTMLElement>('body > footer.app-footer');
  if (!legacy || !legacy.parentNode || !legacySlot.value) return;

  adopted = {
    el: legacy,
    parent: legacy.parentNode,
    nextSibling: legacy.nextSibling,
    role: legacy.getAttribute('role'),
  };
  legacy.setAttribute('role', 'none');
  legacySlot.value.appendChild(legacy);
});

onBeforeUnmount(() => {
  if (!adopted) return;
  const { el, parent, nextSibling, role } = adopted;
  if (role === null) el.removeAttribute('role');
  else el.setAttribute('role', role);
  // nextSibling may itself have moved; fall back to appending.
  if (nextSibling && nextSibling.parentNode === parent) parent.insertBefore(el, nextSibling);
  else parent.appendChild(el);
  adopted = null;
});
</script>

<template>
  <footer class="border-t border-outline-variant bg-surface mt-16">
    <div class="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <div class="grid gap-10 md:grid-cols-5">
        <!-- Brand -->
        <div class="md:col-span-2 space-y-4">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center">
              <i class="bi bi-compass-fill text-white text-[1.15rem] leading-none" aria-hidden="true"></i>
            </div>
            <span class="text-xl font-bold text-on-surface tracking-tight">Guia JS</span>
          </div>
          <p class="text-sm text-on-surface-variant leading-relaxed max-w-sm">
            Guia turístico em tempo real: localização, endereços brasileiros padronizados e dados do IBGE
            sobre o lugar onde você está.
          </p>
          <div class="flex items-center gap-2">
            <a
              href="https://github.com/mpbarbosa/guia.js"
              target="_blank"
              rel="noopener noreferrer"
              class="w-9 h-9 rounded-lg bg-white/5 border border-outline-variant flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-white/10 transition-colors"
              aria-label="guia.js no GitHub"
            >
              <i class="bi bi-github" aria-hidden="true"></i>
            </a>
          </div>
        </div>

        <!-- Link columns -->
        <nav
          v-for="col in columns"
          :key="col.title"
          class="space-y-4"
          :aria-label="col.title"
        >
          <h3 class="text-sm font-semibold text-on-surface">{{ col.title }}</h3>
          <ul class="space-y-3">
            <li v-for="link in col.links" :key="link.label">
              <a
                :href="link.href"
                class="text-sm text-on-surface-variant hover:text-on-surface no-underline transition-colors"
                v-bind="'external' in link ? { target: '_blank', rel: 'noopener noreferrer' } : {}"
              >{{ link.label }}</a>
            </li>
          </ul>
        </nav>
      </div>

      <!-- Bottom bar -->
      <div class="mt-12 pt-6 border-t border-outline-variant flex flex-col sm:flex-row items-center justify-between gap-4">
        <p class="text-xs text-outline">© {{ year }} Guia Turístico · guia.js</p>
        <div ref="legacySlot" class="legacy-footer-slot" data-testid="legacy-footer-slot"></div>
      </div>
    </div>
  </footer>
</template>

<style>
/* Legacy footer adopted into the bottom bar: drop its own chrome. */
.legacy-footer-slot .app-footer {
  background: transparent;
  border: 0;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
}

.legacy-footer-slot .app-version {
  margin: 0;
}

.legacy-footer-slot .lbs-provider-indicator {
  margin: 0;
  border: 0;
  color: #94a3b8;
}
</style>
