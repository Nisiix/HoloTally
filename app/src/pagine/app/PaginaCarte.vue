<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Card from '../../componenti/Card.vue';
import ElencoCarte from '../../componenti/ElencoCarte.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useFormato } from '../../composables/useFormato.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { carteDiProprietari, elencaWallet } from '../../servizi/dati.ts';

const { t } = useI18n();
const formato = useFormato();
const risorsa = useRisorsa(async () => carteDiProprietari((await elencaWallet()).map((w) => w.indirizzo)), {
  vuoto: (c) => c.length === 0,
});
const carte = computed(() => risorsa.dati.value ?? []);
const totale = computed(() => carte.value.reduce((s, c) => s + (c.valoreDichiaratoMicro ?? 0), 0));
const vendite = computed(() => carte.value.reduce((s, c) => s + (c.ultimaVenditaMicro ?? 0), 0));
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('carte.titolo') }}</h1>
  </div>
  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="5" @riprova="risorsa.ricarica">
    <template #vuoto>
      <StatoVuoto icona="carte" :titolo="t('carte.vuoto.titolo')" :testo="t('carte.vuoto.testo')">
        <RouterLink to="/app/wallet" class="rc-btn rc-btn--secondary">{{ t('riepilogo.nessunWallet.azione') }}</RouterLink>
      </StatoVuoto>
    </template>
    <div class="ht-griglia ht-griglia--2">
      <div class="rc-stat">
        <div class="rc-stat__label">{{ t('carte.totale') }}</div>
        <div class="rc-stat__value ht-importo">{{ formato.usdc(totale) }}</div>
        <div class="ht-stat__nota">{{ t('carte.numero', { numero: carte.length }) }}</div>
      </div>
      <div class="rc-stat">
        <div class="rc-stat__label">{{ t('carte.ultimeVendite') }}</div>
        <div class="rc-stat__value ht-importo">{{ formato.usdc(vendite) }}</div>
      </div>
    </div>
    <Card>
      <ElencoCarte :carte="carte" con-valori />
    </Card>
  </StatoRisorsa>
</template>
