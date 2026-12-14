<script setup lang="ts">
import { computed } from 'vue';
import { ICONE, type NomeIcona } from './icone.ts';

const props = withDefaults(defineProps<{ nome: NomeIcona; dimensione?: number }>(), { dimensione: 20 });
const contenuto = computed(() => ICONE[props.nome]);
</script>

<template>
  <!-- Contenuto statico definito in icone.ts, nessun dato dell'utente. -->
  <svg
    class="ht-icona"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    :width="dimensione"
    :height="dimensione"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    v-html="contenuto"
  />
</template>
