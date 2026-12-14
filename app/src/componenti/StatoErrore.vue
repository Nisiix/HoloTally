<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import Icona from './Icona.vue';
import type { CodiceErrore } from '../servizi/errori.ts';

defineProps<{ codice: CodiceErrore }>();
const emit = defineEmits<{ riprova: [] }>();
const { t } = useI18n();
</script>

<template>
  <div class="ht-stato ht-stato--errore" role="alert">
    <span class="rc-feature__icon"><Icona nome="avviso" :dimensione="22" /></span>
    <h2 class="ht-stato__titolo">{{ t('errori.titolo') }}</h2>
    <p class="ht-stato__testo">{{ t(`errori.${codice}`) }}</p>
    <div class="ht-stato__azioni">
      <button type="button" class="rc-btn rc-btn--secondary" @click="emit('riprova')">{{ t('stati.riprova') }}</button>
    </div>
  </div>
</template>
