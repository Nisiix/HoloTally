<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { esportaKoinlyCsv, esportaMovimentiCsv } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import Icona from '../../componenti/Icona.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { scaricaFile } from '../../composables/scarica.ts';
import { leggiMovimenti } from '../../servizi/dati.ts';

const { t } = useI18n();
const avvisi = useAvvisi();
const piano = usePiano();
const annoCorrente = new Date().getFullYear();
const anni = Array.from({ length: 5 }, (_, i) => annoCorrente - i);
const anno = ref(annoCorrente);

const risorsa = useRisorsa(
  async () => {
    await piano.carica();
    if (!piano.regole.value.reportFiscale) return null;
    return leggiMovimenti(`${anno.value}-01-01T00:00:00Z`, `${anno.value + 1}-01-01T00:00:00Z`);
  },
  { vuoto: (m) => m !== null && m.length === 0 },
);
watch(anno, () => void risorsa.ricarica());

const movimenti = computed(() => risorsa.dati.value ?? []);

async function scarica(formato: 'csv' | 'koinly'): Promise<void> {
  const contenuto = formato === 'csv' ? esportaMovimentiCsv(movimenti.value) : esportaKoinlyCsv(movimenti.value);
  scaricaFile(`holotally-${formato === 'csv' ? 'movimenti' : 'koinly'}-${anno.value}.csv`, contenuto, 'text/csv;charset=utf-8');
  await avvisi.successo(t('report.scaricato'));
}
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('report.titolo') }}</h1>
    <p class="ht-intro">{{ t('report.intro') }}</p>
  </div>

  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
    <template #vuoto>
      <div class="ht-campo ht-stretto">
        <label class="ht-campo__etichetta" for="anno-report-vuoto">{{ t('report.anno') }}</label>
        <select id="anno-report-vuoto" v-model.number="anno" class="ht-select">
          <option v-for="a in anni" :key="a" :value="a">{{ a }}</option>
        </select>
      </div>
      <StatoVuoto icona="report" :titolo="t('report.vuoto.titolo')" :testo="t('report.vuoto.testo')" />
    </template>

    <Card v-if="risorsa.dati.value === null" aria-labelledby="titolo-report-free">
      <div class="ht-pila">
        <div class="ht-card-testa">
          <h2 id="titolo-report-free" class="ht-titolo-card">{{ t('report.free.titolo') }}</h2>
          <span class="rc-chip rc-chip--solid">{{ t('comuni.pro') }}</span>
        </div>
        <p class="ht-testo">{{ t('report.free.testo') }}</p>
        <div><RouterLink to="/piani" class="rc-btn rc-btn--secondary">{{ t('comuni.scopriPro') }}</RouterLink></div>
      </div>
    </Card>

    <Card v-else>
      <div class="ht-pila">
        <div class="ht-campo ht-stretto">
          <label class="ht-campo__etichetta" for="anno-report">{{ t('report.anno') }}</label>
          <select id="anno-report" v-model.number="anno" class="ht-select">
            <option v-for="a in anni" :key="a" :value="a">{{ a }}</option>
          </select>
        </div>
        <p class="ht-testo">{{ t('report.operazioni', { numero: movimenti.length }) }}</p>
        <div class="ht-riga-azioni">
          <button type="button" class="rc-btn rc-btn--primary" @click="scarica('csv')"><Icona nome="download" />{{ t('report.csv') }}</button>
          <button type="button" class="rc-btn rc-btn--secondary" @click="scarica('koinly')"><Icona nome="download" />{{ t('report.koinly') }}</button>
        </div>
        <p class="ht-nota">{{ t('report.stimateEscluse') }}</p>
      </div>
    </Card>
  </StatoRisorsa>
</template>
