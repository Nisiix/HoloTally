<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import CampoTesto from './CampoTesto.vue';
import { leggiImporto } from '../composables/validazione.ts';
import type { DatiCartaRitiro } from '../servizi/dati.ts';
import type { CartaRitiro } from '../servizi/modelli.ts';

/** Limiti accettati dall'API (worker/src/rotte/dati.ts). */
const MAX_ETICHETTA = 80;
const MAX_VALORE_EUR = 1_000_000;

/** Nuova carta salvata per il costo di ritiro, o modifica di una esistente (Pro). */
const props = defineProps<{ carta: CartaRitiro | null; inCorso?: boolean }>();
const emit = defineEmits<{ salva: [dati: DatiCartaRitiro]; annulla: [] }>();
const { t } = useI18n();

const modulo = reactive({ etichetta: '', valore: '' });
const errori = reactive({ etichetta: null as string | null, valore: null as string | null });
const cartaId = ref<number | null>(null);

watch(
  () => props.carta,
  (c) => {
    modulo.etichetta = c?.etichetta ?? '';
    modulo.valore = c ? String(c.valoreEur).replace('.', ',') : '';
    cartaId.value = c?.cartaId ?? null;
    errori.etichetta = null;
    errori.valore = null;
  },
  { immediate: true },
);

function invia(): void {
  const etichetta = modulo.etichetta.trim() || null;
  const valore = leggiImporto(modulo.valore);
  // Senza carta collegata serve un nome: l'API rifiuta una carta salvata senza nessuno dei due.
  errori.etichetta = etichetta === null && cartaId.value === null ? t('ritiro.salvate.etichettaMancante') : null;
  errori.valore = valore === null ? t('validazione.importoNonValido') : valore > MAX_VALORE_EUR ? t('ritiro.salvate.valoreFuoriLimite') : null;
  if (errori.etichetta || errori.valore || valore === null) return;
  emit('salva', { cartaId: cartaId.value, etichetta, valoreEur: Math.round(valore * 100) / 100 });
}
</script>

<template>
  <form class="ht-modulo" data-test="modulo-carta-ritiro" novalidate @submit.prevent="invia">
    <p v-if="carta?.cartaId && carta.nome" class="ht-nota">{{ t('ritiro.salvate.collegata', { nome: carta.nome }) }}</p>
    <CampoTesto
      v-model="modulo.etichetta"
      data-test="campo-etichetta"
      :etichetta="t('ritiro.salvate.etichetta')"
      :aiuto="t('ritiro.salvate.etichettaAiuto')"
      :facoltativo="cartaId !== null ? t('comuni.facoltativo') : ''"
      :maxlength="MAX_ETICHETTA"
      :errore="errori.etichetta"
    />
    <CampoTesto v-model="modulo.valore" data-test="campo-valore" :etichetta="t('ritiro.valore')" inputmode="decimal" :errore="errori.valore" />
    <div class="ht-riga-azioni">
      <button type="submit" class="rc-btn rc-btn--primary" :disabled="inCorso">{{ t('comuni.salva') }}</button>
      <button v-if="carta" type="button" class="ht-btn-testo" @click="emit('annulla')">{{ t('comuni.annulla') }}</button>
    </div>
  </form>
</template>
