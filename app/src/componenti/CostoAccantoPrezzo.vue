<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Caricamento from './Caricamento.vue';
import { useFormato } from '../composables/useFormato.ts';
import { useRisorsa } from '../composables/useRisorsa.ts';
import { costoAttesoCarta } from '../composables/costoAtteso.ts';
import { regolaAttuale } from '../servizi/dati.ts';
import type { Carta } from '../servizi/modelli.ts';

/**
 * F7: il costo atteso sta sempre accanto al prezzo per comprare la carta, senza verdetti
 * (docs/VINCOLI-LEGALI.md). Questo componente è l'unico modo di mostrare un prezzo d'acquisto.
 */
const props = defineProps<{ carta: Carta }>();
const { t } = useI18n();
const formato = useFormato();

const regola = useRisorsa(() => (props.carta.packSlug ? regolaAttuale(props.carta.piattaforma, props.carta.packSlug) : Promise.resolve(null)));
const costo = computed(() => (regola.stato.value === 'pronto' ? costoAttesoCarta(props.carta, regola.dati.value) : null));
const aperture = computed(() => (costo.value ? formato.value.numero(costo.value.aperturePreviste) : ''));
</script>

<template>
  <div class="ht-accanto" data-test="costo-accanto-prezzo">
    <div class="rc-stat">
      <div class="rc-stat__label">{{ t('costoAtteso.prezzo') }}</div>
      <div class="ht-valore-usdc">
        {{ carta.ultimaVenditaMicro !== null ? formato.usdc(carta.ultimaVenditaMicro) : t('comuni.nonDisponibile') }}
      </div>
      <div class="ht-stat__nota">{{ t('costoAtteso.prezzoNota') }}</div>
    </div>
    <div class="rc-stat">
      <div class="rc-stat__label">{{ t('costoAtteso.costo') }}</div>
      <Caricamento v-if="regola.stato.value === 'caricamento'" :righe="2" />
      <template v-else-if="costo">
        <div class="ht-valore-usdc">{{ formato.usdc(costo.costoLordoMicro) }}</div>
        <div class="ht-stat__nota">
          {{ t('costoAtteso.costoNota', { aperture, netto: formato.usdc(costo.costoNettoMicro) }) }}
        </div>
      </template>
      <div v-else class="ht-stat__nota">{{ t('costoAtteso.nonDisponibile') }}</div>
    </div>
  </div>
  <p class="ht-nota">{{ t('costoAtteso.spiegazione') }}</p>
</template>
