<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import Importo from './Importo.vue';
import { useFormato } from '../composables/useFormato.ts';
import type { ConfrontoRitiro } from '../servizi/modelli.ts';

/**
 * Confronto del costo di ritiro tra piattaforme, nell'ordine fisso dell'API (mai una classifica).
 * Una piattaforma senza tariffa pubblicata mostra "Tariffa non disponibile", senza numeri.
 */
defineProps<{ confronto: ConfrontoRitiro }>();
const { t } = useI18n();
const formato = useFormato();
</script>

<template>
  <div class="ht-pila">
    <p class="ht-testo">{{ t('ritiro.confrontoPer', { valore: formato.euro(confronto.valoreEur) }) }}</p>
    <div class="ht-tabella-scorri">
      <table class="ht-tabella">
        <caption class="ht-sr">{{ t('ritiro.confronto') }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ t('ritiro.colonne.piattaforma') }}</th>
            <th scope="col" class="ht-num">{{ t('ritiro.colonne.totale') }}</th>
            <th scope="col">{{ t('ritiro.colonne.tariffa') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in confronto.voci" :key="v.piattaforma" data-test="voce-confronto">
            <th scope="row">{{ t(`piattaforme.${v.piattaforma}`) }}</th>
            <template v-if="v.stato === 'disponibile'">
              <td class="ht-num"><Importo :valore="v.costo.totaleEur" /></td>
              <td class="ht-nota">{{ t('ritiro.tariffaFonte', { data: formato.data(v.tariffa.validoDal), fonte: v.tariffa.fonte }) }}</td>
            </template>
            <td v-else colspan="2">{{ t('ritiro.tariffaNonDisponibile') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="ht-nota">{{ t('ritiro.ordineFisso') }}</p>
  </div>
</template>
