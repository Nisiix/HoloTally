<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  calcolaRiepilogo,
  cambioDelGiorno,
  microAEur,
  riepilogoMensile,
  riepilogoPerPiattaforma,
  type Movimento,
} from '@holotally/core';
import Card from './Card.vue';
import StatTile from './StatTile.vue';
import Importo from './Importo.vue';
import { useFormato } from '../composables/useFormato.ts';

const props = defineProps<{
  movimenti: readonly Movimento[];
  cambi: ReadonlyMap<string, number>;
  valoreCarteMicro: number;
  ultimaVenditaMicro?: number | null;
  /** Mesi mostrati (12 nel Free); null = tutto lo storico. */
  mesi: number | null;
  perPiattaforma: boolean;
}>();

const { t } = useI18n();
const formato = useFormato();
const oggi = new Date().toISOString();

const cambioOggi = computed(() => cambioDelGiorno(props.cambi, oggi));
const valoreCarteEur = computed(() => microAEur(props.valoreCarteMicro, cambioOggi.value));
const ultimaVenditaEur = computed(() =>
  props.ultimaVenditaMicro ? microAEur(props.ultimaVenditaMicro, cambioOggi.value) : null,
);
const riepilogo = computed(() => calcolaRiepilogo(props.movimenti, props.cambi, valoreCarteEur.value));
const mensile = computed(() => {
  const righe = riepilogoMensile(props.movimenti, props.cambi);
  return props.mesi === null ? righe : righe.slice(0, props.mesi);
});
const piattaforme = computed(() => [...riepilogoPerPiattaforma(props.movimenti, props.cambi).entries()]);
</script>

<template>
  <div class="ht-pila">
    <div class="ht-griglia ht-griglia--4">
      <StatTile :etichetta="t('riepilogo.speso')" :valore="riepilogo.spesoEur">
        {{ t('riepilogo.acquisti', { numero: riepilogo.acquisti }) }}
      </StatTile>
      <StatTile :etichetta="t('riepilogo.rientrato')" :valore="riepilogo.rientratoEur" />
      <StatTile :etichetta="t('riepilogo.valoreCarte')" :qualifica="t('comuni.valoreDichiarato')" :valore="riepilogo.valoreCarteEur">
        <template v-if="ultimaVenditaEur !== null">
          {{ t('riepilogo.ultimaVendita', { importo: formato.euro(ultimaVenditaEur) }) }}
        </template>
      </StatTile>
      <StatTile :etichetta="t('riepilogo.netto')" :valore="riepilogo.nettoEur" segno />
    </div>
    <p v-if="riepilogo.quotaStimata > 0" class="ht-nota" data-test="quota-stimata">
      <span class="rc-chip">{{ t('comuni.stimato') }}</span>
      {{ t('riepilogo.quotaStimata', { quota: formato.percentuale(riepilogo.quotaStimata) }) }}
    </p>
    <p class="ht-nota">{{ t('riepilogo.importiNota') }}</p>

    <div class="ht-griglia ht-griglia--2">
      <Card aria-labelledby="titolo-mesi">
        <div class="ht-card-testa">
          <h2 id="titolo-mesi" class="ht-titolo-card">{{ t('riepilogo.perMese') }}</h2>
        </div>
        <div class="ht-tabella-scorri">
          <table class="ht-tabella">
            <thead>
              <tr>
                <th scope="col">{{ t('riepilogo.mese') }}</th>
                <th scope="col" class="ht-num">{{ t('riepilogo.speso') }}</th>
                <th scope="col" class="ht-num">{{ t('riepilogo.rientrato') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in mensile" :key="r.mese">
                <th scope="row">{{ formato.mese(r.mese) }}</th>
                <td class="ht-num">
                  <Importo :valore="r.spesoEur" />
                  <span v-if="r.spesoStimatoEur > 0" class="ht-nota"> ({{ t('comuni.stimato') }})</span>
                </td>
                <td class="ht-num"><Importo :valore="r.rientratoEur" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="mesi !== null" class="ht-nota">{{ t('riepilogo.storicoFree') }}</p>
      </Card>

      <Card aria-labelledby="titolo-piattaforme">
        <div class="ht-card-testa">
          <h2 id="titolo-piattaforme" class="ht-titolo-card">{{ t('riepilogo.perPiattaforma') }}</h2>
          <span v-if="!perPiattaforma" class="rc-chip rc-chip--solid">{{ t('comuni.pro') }}</span>
        </div>
        <div v-if="perPiattaforma" class="ht-tabella-scorri">
          <table class="ht-tabella">
            <thead>
              <tr>
                <th scope="col">{{ t('riepilogo.piattaforma') }}</th>
                <th scope="col" class="ht-num">{{ t('riepilogo.speso') }}</th>
                <th scope="col" class="ht-num">{{ t('riepilogo.rientrato') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="[p, tot] in piattaforme" :key="p">
                <th scope="row">{{ t(`piattaforme.${p}`) }}</th>
                <td class="ht-num"><Importo :valore="tot.spesoEur" /></td>
                <td class="ht-num"><Importo :valore="tot.rientratoEur" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="ht-pila">
          <p class="ht-testo">{{ t('riepilogo.perPiattaformaPro') }}</p>
          <RouterLink to="/piani" class="ht-btn-testo">{{ t('comuni.scopriPro') }}</RouterLink>
        </div>
      </Card>
    </div>
  </div>
</template>
