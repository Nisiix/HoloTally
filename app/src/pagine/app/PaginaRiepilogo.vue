<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Limite, Movimento } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import VistaRiepilogo from '../../componenti/VistaRiepilogo.vue';
import BarraLimite from '../../componenti/BarraLimite.vue';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { valutaLimiti } from '../../composables/limiti.ts';
import { carteDiProprietari, elencaLimiti, elencaWallet, leggiCambi, leggiMovimenti } from '../../servizi/dati.ts';
import type { Carta, WalletUtente } from '../../servizi/modelli.ts';

interface DatiRiepilogo {
  wallet: WalletUtente[];
  movimenti: Movimento[];
  carte: Carta[];
  limiti: Limite[];
  cambi: Map<string, number>;
}

const { t } = useI18n();
const piano = usePiano();

const risorsa = useRisorsa<DatiRiepilogo>(
  async () => {
    const [wallet] = await Promise.all([elencaWallet(), piano.carica()]);
    if (wallet.length === 0) return { wallet, movimenti: [], carte: [], limiti: [], cambi: new Map() };
    const [movimenti, carte, limiti] = await Promise.all([
      leggiMovimenti(),
      carteDiProprietari(wallet.map((w) => w.indirizzo)),
      elencaLimiti(),
    ]);
    const prima = movimenti[0]?.data ?? new Date().toISOString();
    return { wallet, movimenti, carte, limiti, cambi: await leggiCambi(prima) };
  },
  { vuoto: (d) => d.wallet.length === 0 },
);

const dati = computed(() => risorsa.dati.value);
const senzaDati = computed(() => !!dati.value && dati.value.movimenti.length === 0 && dati.value.carte.length === 0);
const valoreCarteMicro = computed(() => (dati.value?.carte ?? []).reduce((s, c) => s + (c.valoreDichiaratoMicro ?? 0), 0));
const ultimaVenditaMicro = computed(() => (dati.value?.carte ?? []).reduce((s, c) => s + (c.ultimaVenditaMicro ?? 0), 0));
const limiti = computed(() => (dati.value ? valutaLimiti(dati.value.limiti, dati.value.movimenti, dati.value.cambi, new Date()) : []));
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('riepilogo.titolo') }}</h1>
  </div>
  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="6" @riprova="risorsa.ricarica">
    <template #vuoto>
      <StatoVuoto icona="wallet" :titolo="t('riepilogo.nessunWallet.titolo')" :testo="t('riepilogo.nessunWallet.testo')">
        <RouterLink to="/app/wallet" class="rc-btn rc-btn--primary">{{ t('riepilogo.nessunWallet.azione') }}</RouterLink>
      </StatoVuoto>
    </template>
    <template v-if="dati">
      <StatoVuoto
        v-if="senzaDati"
        icona="riepilogo"
        :titolo="t('riepilogo.nessunMovimento.titolo')"
        :testo="t('riepilogo.nessunMovimento.testo')"
      />
      <VistaRiepilogo
        v-else
        :movimenti="dati.movimenti"
        :cambi="dati.cambi"
        :valore-carte-micro="valoreCarteMicro"
        :ultima-vendita-micro="ultimaVenditaMicro"
        :mesi="piano.regole.value.storicoMesi"
        :per-piattaforma="piano.pro.value"
      />
      <Card aria-labelledby="titolo-limiti">
        <div class="ht-card-testa">
          <h2 id="titolo-limiti" class="ht-titolo-card">{{ t('riepilogo.limiteTitolo') }}</h2>
          <RouterLink to="/app/limiti" class="ht-btn-testo">{{ limiti.length ? t('comuni.modifica') : t('riepilogo.impostaLimite') }}</RouterLink>
        </div>
        <div v-if="limiti.length" class="ht-pila">
          <BarraLimite v-for="l in limiti" :key="l.limite.id" :valutato="l" />
        </div>
        <p v-else class="ht-testo">{{ t('riepilogo.nessunLimite') }}</p>
      </Card>
    </template>
  </StatoRisorsa>
</template>
