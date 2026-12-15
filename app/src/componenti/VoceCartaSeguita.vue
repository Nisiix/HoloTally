<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { SOGLIA_DIFFERENZA_PCT, superaSoglia } from '@holotally/core';
import CampoTesto from './CampoTesto.vue';
import Icona from './Icona.vue';
import { useFormato } from '../composables/useFormato.ts';
import type { CartaSeguita } from '../servizi/modelli.ts';

/**
 * Una carta seguita: proprietario attuale, ultima vendita, prezzo per piattaforma con la sua fonte,
 * differenza tra i prezzi e soglia dell'avviso. La soglia si modifica solo se `modificabile` (Pro).
 */
const props = defineProps<{ voce: CartaSeguita; modificabile: boolean; inCorso?: boolean }>();
const emit = defineEmits<{ soglia: [valore: number | null]; rimuovi: [] }>();
const { t } = useI18n();
const formato = useFormato();

const attiva = ref(true);
const testoSoglia = ref('');
const errore = ref<string | null>(null);

watch(
  () => props.voce.sogliaDifferenzaPct,
  (soglia) => {
    attiva.value = soglia !== null;
    testoSoglia.value = String(soglia ?? SOGLIA_DIFFERENZA_PCT.predefinita);
    errore.value = null;
  },
  { immediate: true },
);

const nome = computed(() => props.voce.carta.nome ?? t('carta.titoloSenzaNome'));
const voto = computed(() => `${props.voce.carta.grader ?? ''} ${props.voce.carta.voto ?? ''}`.trim());
const raggiunta = computed(
  () => props.voce.sogliaDifferenzaPct !== null && superaSoglia(props.voce.differenza, props.voce.sogliaDifferenzaPct),
);

function leggiSoglia(testo: string): number | null {
  const n = Number(testo.trim());
  return Number.isInteger(n) && n >= SOGLIA_DIFFERENZA_PCT.minima && n <= SOGLIA_DIFFERENZA_PCT.massima ? n : null;
}

function salva(): void {
  if (!attiva.value) {
    errore.value = null;
    emit('soglia', null);
    return;
  }
  const soglia = leggiSoglia(testoSoglia.value);
  if (soglia === null) {
    errore.value = t('seguiti.soglia.nonValida');
    return;
  }
  errore.value = null;
  emit('soglia', soglia);
}
</script>

<template>
  <div class="ht-seguita">
    <div class="ht-card-testa">
      <h3 class="ht-elenco__titolo"><RouterLink :to="`/carta/${voce.carta.id}`">{{ nome }}</RouterLink></h3>
      <p class="ht-riga-azioni">
        <span class="rc-chip">{{ t(`piattaforme.${voce.carta.piattaforma}`) }}</span>
        <span v-if="voce.carta.voto" class="rc-chip">{{ t('carta.voto', { voto }) }}</span>
        <span v-if="voce.carta.certificato" class="ht-nota">{{ t('carta.certificato', { grader: voce.carta.grader ?? '', numero: voce.carta.certificato }) }}</span>
      </p>
    </div>

    <dl class="ht-seguita__fatti">
      <div>
        <dt>{{ t('carta.proprietario') }}</dt>
        <dd>
          <span v-if="voce.carta.proprietario" class="ht-indirizzo">{{ formato.indirizzo(voce.carta.proprietario) }}</span>
          <template v-else>{{ t('seguiti.carte.nessunProprietario') }}</template>
        </dd>
      </div>
      <div>
        <dt>{{ t('carta.ultimaVendita') }}</dt>
        <dd>
          <template v-if="voce.ultimaVendita && voce.ultimaVendita.piattaforma">
            {{ t('seguiti.carte.venditaSu', { prezzo: formato.usdc(voce.ultimaVendita.prezzoMicro), piattaforma: t(`piattaforme.${voce.ultimaVendita.piattaforma}`), data: formato.data(voce.ultimaVendita.data) }) }}
          </template>
          <template v-else-if="voce.ultimaVendita">
            {{ t('seguiti.carte.vendita', { prezzo: formato.usdc(voce.ultimaVendita.prezzoMicro), data: formato.data(voce.ultimaVendita.data) }) }}
          </template>
          <template v-else>{{ t('seguiti.carte.nessunaVendita') }}</template>
        </dd>
      </div>
    </dl>

    <template v-if="voce.differenza">
      <div class="ht-tabella-scorri">
        <table class="ht-tabella" data-test="prezzi-piattaforma">
          <caption class="ht-sr">{{ t('seguiti.prezzi.titolo') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ t('seguiti.prezzi.piattaforma') }}</th>
              <th scope="col" class="ht-num">{{ t('seguiti.prezzi.prezzo') }}</th>
              <th scope="col">{{ t('seguiti.prezzi.fonte') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in voce.differenza.prezzi" :key="p.piattaforma">
              <th scope="row">{{ t(`piattaforme.${p.piattaforma}`) }}</th>
              <td class="ht-num">{{ formato.usdc(p.micro) }}</td>
              <td>{{ p.fonte === 'vendita' ? t('seguiti.prezzi.fonteVendita', { data: formato.data(p.il) }) : t('seguiti.prezzi.fonteDichiarato', { data: formato.data(p.il) }) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="ht-testo">
        {{ t('seguiti.prezzi.differenza', { percentuale: formato.numero(voce.differenza.differenzaPct), importo: formato.usdc(voce.differenza.differenzaMicro) }) }}
        <template v-if="raggiunta"> {{ t('seguiti.prezzi.raggiungeSoglia') }}</template>
      </p>
    </template>
    <p v-else class="ht-nota">{{ t('seguiti.prezzi.nessunConfronto') }}</p>

    <form v-if="modificabile" class="ht-soglia" data-test="soglia" novalidate @submit.prevent="salva">
      <label class="ht-casella"><input v-model="attiva" type="checkbox" />{{ t('seguiti.soglia.attiva') }}</label>
      <CampoTesto
        v-if="attiva"
        v-model="testoSoglia"
        :etichetta="t('seguiti.soglia.valore')"
        inputmode="numeric"
        :maxlength="3"
        :aiuto="t('seguiti.soglia.aiuto')"
        :errore="errore"
      />
      <button type="submit" class="rc-btn rc-btn--secondary" :disabled="inCorso">{{ t('comuni.salva') }}</button>
    </form>
    <p v-else class="ht-nota">
      {{ voce.sogliaDifferenzaPct === null ? t('seguiti.soglia.spenta') : t('seguiti.soglia.impostata', { percentuale: voce.sogliaDifferenzaPct }) }}
    </p>

    <div>
      <button
        type="button"
        class="rc-btn rc-btn--secondary ht-btn-distruttivo"
        data-test="rimuovi"
        :aria-label="`${t('seguiti.nonSeguire')}: ${nome}`"
        :disabled="inCorso"
        @click="emit('rimuovi')"
      >
        <Icona nome="elimina" />{{ t('seguiti.nonSeguire') }}
      </button>
    </div>
  </div>
</template>
