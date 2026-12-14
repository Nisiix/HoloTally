<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import Caricamento from './Caricamento.vue';
import StatoErrore from './StatoErrore.vue';
import StatoVuoto from './StatoVuoto.vue';
import type { StatoRisorsa } from '../composables/useRisorsa.ts';
import type { CodiceErrore } from '../servizi/errori.ts';

defineProps<{ stato: StatoRisorsa; errore: CodiceErrore | null; righe?: number }>();
const emit = defineEmits<{ riprova: [] }>();
const { t } = useI18n();
</script>

<template>
  <Caricamento v-if="stato === 'caricamento'" :righe="righe" />
  <StatoVuoto
    v-else-if="stato === 'non_configurato'"
    icona="impostazioni"
    :titolo="t('stati.nonConfigurato.titolo')"
    :testo="t('stati.nonConfigurato.testo')"
  />
  <StatoErrore v-else-if="stato === 'errore'" :codice="errore ?? 'errore_interno'" @riprova="emit('riprova')" />
  <slot v-else-if="stato === 'vuoto'" name="vuoto" />
  <slot v-else />
</template>
