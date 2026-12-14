<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import CampoTesto from './CampoTesto.vue';
import { validaIndirizzo } from '../composables/validazione.ts';
import type { FamigliaIndirizzo } from '@holotally/core';

/** Modulo per aggiungere un wallet in sola lettura: valida l'indirizzo con @holotally/core. */
defineProps<{ disabilitato?: boolean; inCorso?: boolean }>();
const emit = defineEmits<{ aggiungi: [dati: { famiglia: FamigliaIndirizzo; indirizzo: string; etichetta: string | null }] }>();
const { t } = useI18n();

const indirizzo = ref('');
const etichetta = ref('');
const erroreIndirizzo = ref<string | null>(null);
const erroreEtichetta = ref<string | null>(null);

function invia(): void {
  const esito = validaIndirizzo(indirizzo.value);
  erroreIndirizzo.value = esito.ok ? null : t(`validazione.${esito.errore}`);
  const nome = etichetta.value.trim();
  erroreEtichetta.value = nome.length > 40 ? t('validazione.etichettaLunga') : null;
  if (!esito.ok || erroreEtichetta.value) return;
  emit('aggiungi', { famiglia: esito.famiglia, indirizzo: esito.indirizzo, etichetta: nome || null });
}

function azzera(): void {
  indirizzo.value = '';
  etichetta.value = '';
}

defineExpose({ azzera });
</script>

<template>
  <form class="ht-modulo" novalidate data-test="modulo-wallet" @submit.prevent="invia">
    <CampoTesto
      v-model="indirizzo"
      :etichetta="t('wallet.aggiungi.campo')"
      :aiuto="t('prova.aiuto')"
      :errore="erroreIndirizzo"
      data-test="campo-indirizzo"
    />
    <CampoTesto
      v-model="etichetta"
      :etichetta="t('wallet.aggiungi.nome')"
      :facoltativo="t('comuni.facoltativo')"
      :aiuto="t('wallet.aggiungi.nomeAiuto')"
      :errore="erroreEtichetta"
      :maxlength="40"
      data-test="campo-etichetta"
    />
    <div>
      <button type="submit" class="rc-btn rc-btn--primary" :disabled="disabilitato || inCorso">{{ t('wallet.aggiungi.azione') }}</button>
    </div>
  </form>
</template>
