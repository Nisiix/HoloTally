<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Movimento } from '@holotally/core';
import CampoTesto from '../../componenti/CampoTesto.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import VistaRiepilogo from '../../componenti/VistaRiepilogo.vue';
import Icona from '../../componenti/Icona.vue';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { validaIndirizzo } from '../../composables/validazione.ts';
import { anteprima } from '../../servizi/api.ts';
import { leggiCambi } from '../../servizi/dati.ts';

interface DatiAnteprima {
  movimenti: Movimento[];
  cambi: Map<string, number>;
  valoreCarteMicro: number;
  parziale: boolean;
}

const { t } = useI18n();
const testo = ref('');
const errore = ref<string | null>(null);
const inviato = ref(false);
let indirizzo = '';

const esito = computed(() => validaIndirizzo(testo.value));
const famigliaRiconosciuta = computed(() => (esito.value.ok ? t(`famiglie.${esito.value.famiglia}`) : null));

const risorsa = useRisorsa<DatiAnteprima>(
  async () => {
    const r = await anteprima(indirizzo);
    const vuota = r.movimenti.length === 0 && r.valoreCarteMicro === 0;
    const primaData = r.movimenti.map((m) => m.data).sort()[0];
    const cambi = vuota ? new Map<string, number>() : await leggiCambi(primaData);
    return { movimenti: r.movimenti, cambi, valoreCarteMicro: r.valoreCarteMicro, parziale: r.parziale };
  },
  { immediata: false, vuoto: (d) => d.movimenti.length === 0 && d.valoreCarteMicro === 0 },
);

function invia(): void {
  const e = esito.value;
  if (!e.ok) {
    errore.value = t(`validazione.${e.errore}`);
    return;
  }
  errore.value = null;
  indirizzo = e.indirizzo;
  inviato.value = true;
  void risorsa.ricarica();
}
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('prova.titolo') }}</h1>
      <p class="ht-intro">{{ t('prova.intro') }}</p>
    </div>
    <p class="ht-avviso" role="note"><Icona nome="info" />{{ t('prova.avviso') }}</p>

    <form class="ht-modulo" novalidate @submit.prevent="invia">
      <CampoTesto
        v-model="testo"
        :etichetta="t('prova.campo')"
        :aiuto="famigliaRiconosciuta ? t('prova.riconosciuto', { famiglia: famigliaRiconosciuta }) : t('prova.aiuto')"
        :errore="errore"
        data-test="campo-indirizzo"
      />
      <div class="ht-riga-azioni">
        <button type="submit" class="rc-btn rc-btn--primary" :disabled="risorsa.stato.value === 'caricamento' && inviato">
          {{ t('prova.azione') }}
        </button>
        <RouterLink to="/guida#indirizzi" class="ht-btn-testo">{{ t('prova.dove') }}</RouterLink>
      </div>
    </form>

    <section v-if="inviato" aria-live="polite" data-test="risultato-anteprima">
      <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="4" @riprova="risorsa.ricarica">
        <template #vuoto>
          <StatoVuoto icona="wallet" :titolo="t('prova.vuoto.titolo')" :testo="t('prova.vuoto.testo')" />
        </template>
        <div v-if="risorsa.dati.value" class="ht-pila">
          <p v-if="risorsa.dati.value.parziale" class="ht-avviso ht-avviso--neutro" data-test="avviso-parziale">
            <Icona nome="avviso" />{{ t('prova.parziale') }}
          </p>
          <VistaRiepilogo
            :movimenti="risorsa.dati.value.movimenti"
            :cambi="risorsa.dati.value.cambi"
            :valore-carte-micro="risorsa.dati.value.valoreCarteMicro"
            :mesi="12"
            :per-piattaforma="false"
          />
          <RouterLink to="/accedi" class="ht-btn-testo">{{ t('prova.salva') }}</RouterLink>
        </div>
      </StatoRisorsa>
    </section>
  </div>
</template>
