<script setup lang="ts">
/**
 * Centered section heading: pill badge, title with an optional gradient
 * highlight, and a muted lead paragraph.
 */
interface Props {
  badge?: string;
  title?: string;
  highlight?: string;
  subtitle?: string;
  align?: 'center' | 'left';
}

const props = withDefaults(defineProps<Props>(), {
  badge: '',
  title: '',
  highlight: '',
  subtitle: '',
  align: 'center',
});
</script>

<template>
  <header
    class="space-y-4"
    :class="props.align === 'center' ? 'text-center mx-auto max-w-3xl' : 'text-left'"
  >
    <span v-if="props.badge" class="pill-badge">{{ props.badge }}</span>
    <h2 class="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-on-surface leading-tight">
      <template v-if="props.title">{{ `${props.title} ` }}</template><span v-if="props.highlight" class="gradient-text">{{ props.highlight }}</span>
    </h2>
    <p v-if="props.subtitle" class="text-base sm:text-lg text-on-surface-variant leading-relaxed">
      {{ props.subtitle }}
    </p>
  </header>
</template>
