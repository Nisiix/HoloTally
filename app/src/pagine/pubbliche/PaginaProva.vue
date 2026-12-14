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
  limiteTransazioni: number | null;
  transazioni: number | null;
}

const { t } = useI18n();
const testo = ref('');
const errore = ref<string | null>(null);
const inviato = ref(false);
let indirizzo = '';
let famigliaInviata: string | null = null;

const esito = computed(() => validaIndirizzo(testo.value));
const famigliaRiconosciuta = computed(() => (esito.value.ok ? t(`famiglie.${esito.value.famiglia}`) : null));

const risorsa = useRisorsa<DatiAnteprima>(
  async () => {
    const r = await anteprima(indirizzo);
    const vuota = r.movimenti.length === 0 && r.valoreCarteMicro === 0;
    const primaData = r.movimenti.map((m) => m.data).sort()[0];
    const cambi = vuota ? new Map<string, number>() : await leggiCambi(primaData);
    return {
      movimenti: r.movimenti,
      cambi,
      valoreCarteMicro: r.valoreCarteMicro,
      parziale: r.parziale,
      limiteTransazioni: r.limiteTransazioni,
      transazioni: r.transazioni,
    };
  },
  { immediata: false, vuoto: (d) => d.movimenti.length === 0 && d.valoreCarteMicro === 0 },
);

/** Nota sulla lettura parziale: solo le transazioni più recenti, lo storico completo dopo l'accesso. */
const notaParziale = computed(() => {
  const d = risorsa.dati.value;
  if (!d?.parziale) return null;
  const parti = [t('prova.parziale')];
  if (famigliaInviata === 'solana' && d.limiteTransazioni) parti.push(t('prova.limiteSolana', { limite: d.limiteTransazioni }));
  if (d.transazioni !== null) parti.push(t('prova.transazioniLette', { numero: d.transazioni }));
  return parti.join(' ');
});

function invia(): void {
  const e = esito.value;
  if (!e.ok) {
    errore.value = t(`validazione.${e.errore}`);
    return;
  }
  errore.value = null;
  indirizzo = e.indirizzo;
  famigliaInviata = e.famiglia;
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
          <div class="ht-pila">
            <StatoVuoto icona="wallet" :titolo="t('prova.vuoto.titolo')" :testo="t('prova.vuoto.testo')">
              <RouterLink to="/accedi" class="rc-btn rc-btn--secondary">{{ t('prova.salva') }}</RouterLink>
            </StatoVuoto>
            <p v-if="notaParziale" class="ht-avviso ht-avviso--neutro" role="note" data-test="avviso-parziale">
              <Icona nome="info" />{{ notaParziale }}
            </p>
          </div>
        </template>
        <div v-if="risorsa.dati.value" class="ht-pila">
          <p v-if="notaParziale" class="ht-avviso ht-avviso--neutro" role="note" data-test="avviso-parziale">
            <Icona nome="info" />{{ notaParziale }}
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
