<script setup lang="ts">
import Caricamento from './Caricamento.vue';
import StatoErrore from './StatoErrore.vue';
import type { StatoRisorsa } from '../composables/useRisorsa.ts';
import type { CodiceErrore } from '../servizi/errori.ts';

defineProps<{ stato: StatoRisorsa; errore: CodiceErrore | null; righe?: number }>();
const emit = defineEmits<{ riprova: [] }>();
</script>

<template>
  <Caricamento v-if="stato === 'caricamento'" :righe="righe" />
  <StatoErrore v-else-if="stato === 'errore'" :codice="errore ?? 'errore_interno'" @riprova="emit('riprova')" />
  <slot v-else-if="stato === 'vuoto'" name="vuoto" />
  <slot v-else />
</template>
