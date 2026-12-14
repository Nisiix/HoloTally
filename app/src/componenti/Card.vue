<script setup lang="ts">
withDefaults(defineProps<{ variante?: 'base' | 'raised' | 'muted'; tag?: string }>(), { variante: 'base', tag: 'section' });
</script>

<template>
  <component :is="tag" class="rc-card" :class="{ 'rc-card--raised': variante === 'raised', 'rc-card--muted': variante === 'muted' }">
    <slot />
  </component>
</template>
