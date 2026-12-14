<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { costoRitiro, type CostoRitiro, type Piattaforma, type TariffaRitiro } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import CampoTesto from '../../componenti/CampoTesto.vue';
import Importo from '../../componenti/Importo.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useFormato } from '../../composables/useFormato.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { useSessione } from '../../composables/useSessione.ts';
import { leggiImporto } from '../../composables/validazione.ts';
import { leggiTariffe } from '../../servizi/dati.ts';

const MANUALE = 'manuale';
const { t } = useI18n();
const formato = useFormato();
const { autenticato } = useSessione();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    if (autenticato.value) await piano.carica().catch(() => undefined);
    return leggiTariffe();
  },
  { vuoto: (r) => r.length === 0 },
);

const valoreTesto = ref('');
const scelta = ref<Piattaforma | typeof MANUALE>(MANUALE);
const manuale = reactive({ spedizione: '', commissioni: '', sdoganamento: '', dazio: '0', iva: '22', ue: false });

watch(
  () => risorsa.dati.value,
  (tariffe) => {
    if (tariffe?.[0] && scelta.value === MANUALE) scelta.value = tariffe[0].piattaforma;
  },
);

function numero(testo: string): number {
  const n = Number(testo.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

const tariffaManuale = computed<TariffaRitiro>(() => ({
  spedizioneEur: numero(manuale.spedizione),
  commissioniEur: numero(manuale.commissioni),
  sdoganamentoEur: numero(manuale.sdoganamento),
  dazioQuota: numero(manuale.dazio) / 100,
  ivaQuota: numero(manuale.iva) / 100,
  origineUe: manuale.ue,
}));

const valore = computed(() => leggiImporto(valoreTesto.value));
const erroreValore = computed(() => (valoreTesto.value.trim() && valore.value === null ? t('validazione.importoNonValido') : null));
const tariffaScelta = computed<TariffaRitiro | null>(() =>
  scelta.value === MANUALE ? tariffaManuale.value : (risorsa.dati.value ?? []).find((x) => x.piattaforma === scelta.value) ?? null,
);
const risultato = computed<CostoRitiro | null>(() =>
  valore.value !== null && tariffaScelta.value ? costoRitiro(valore.value, tariffaScelta.value) : null,
);
const confronto = computed(() =>
  valore.value === null ? [] : (risorsa.dati.value ?? []).map((tar) => ({ tar, costo: costoRitiro(valore.value as number, tar) })),
);
const voci = ['spedizione', 'commissioni', 'sdoganamento', 'dazio', 'iva'] as const;
const chiaviCosto: Record<(typeof voci)[number], keyof CostoRitiro> = {
  spedizione: 'spedizioneEur',
  commissioni: 'commissioniEur',
  sdoganamento: 'sdoganamentoEur',
  dazio: 'dazioEur',
  iva: 'ivaEur',
};
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('ritiro.titolo') }}</h1>
      <p class="ht-intro">{{ t('ritiro.intro') }}</p>
    </div>

    <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
      <template #vuoto>
        <StatoVuoto icona="spedizione" :titolo="t('ritiro.vuoto.titolo')" :testo="t('ritiro.vuoto.testo')" />
      </template>
    </StatoRisorsa>

    <div class="ht-griglia ht-griglia--2">
      <Card :aria-label="t('ritiro.titolo')">
        <form class="ht-modulo" novalidate @submit.prevent>
          <CampoTesto v-model="valoreTesto" :etichetta="t('ritiro.valore')" inputmode="decimal" :errore="erroreValore" />
          <div class="ht-campo">
            <label class="ht-campo__etichetta" for="ritiro-piattaforma">{{ t('ritiro.piattaforma') }}</label>
            <select id="ritiro-piattaforma" v-model="scelta" class="ht-select">
              <option v-for="tar in risorsa.dati.value ?? []" :key="tar.id" :value="tar.piattaforma">
                {{ t(`piattaforme.${tar.piattaforma}`) }} · {{ t('ritiro.tariffaDel', { data: formato.data(tar.validoDal) }) }}
              </option>
              <option :value="MANUALE">{{ t('ritiro.manuale') }}</option>
            </select>
          </div>
          <fieldset v-if="scelta === MANUALE" class="ht-gruppo ht-pila">
            <legend>{{ t('ritiro.manuale') }}</legend>
            <CampoTesto v-model="manuale.spedizione" :etichetta="t('ritiro.campi.spedizione')" inputmode="decimal" />
            <CampoTesto v-model="manuale.commissioni" :etichetta="t('ritiro.campi.commissioni')" inputmode="decimal" />
            <CampoTesto v-model="manuale.sdoganamento" :etichetta="t('ritiro.campi.sdoganamento')" inputmode="decimal" />
            <CampoTesto v-model="manuale.dazio" :etichetta="t('ritiro.campi.dazio')" inputmode="decimal" />
            <CampoTesto v-model="manuale.iva" :etichetta="t('ritiro.campi.iva')" inputmode="decimal" />
            <label class="ht-casella"><input v-model="manuale.ue" type="checkbox" />{{ t('ritiro.campi.ue') }}</label>
          </fieldset>
        </form>
      </Card>

      <Card v-if="risultato" aria-labelledby="titolo-risultato" aria-live="polite">
        <h2 id="titolo-risultato" class="ht-titolo-card ht-card-testa">{{ t('ritiro.totale') }}</h2>
        <div class="rc-stat">
          <div class="rc-stat__label">{{ t('ritiro.totale') }}</div>
          <div class="rc-stat__value"><Importo :valore="risultato.totaleEur" /></div>
        </div>
        <table class="ht-tabella">
          <tbody>
            <tr v-for="v in voci" :key="v">
              <th scope="row">{{ t(`ritiro.voci.${v}`) }}</th>
              <td class="ht-num"><Importo :valore="risultato[chiaviCosto[v]]" /></td>
            </tr>
          </tbody>
        </table>
      </Card>
    </div>

    <Card v-if="confronto.length > 1" aria-labelledby="titolo-confronto">
      <div class="ht-card-testa">
        <h2 id="titolo-confronto" class="ht-titolo-card">{{ t('ritiro.confronto') }}</h2>
        <span v-if="!piano.pro.value" class="rc-chip rc-chip--solid">{{ t('comuni.pro') }}</span>
      </div>
      <table v-if="piano.pro.value" class="ht-tabella">
        <tbody>
          <tr v-for="r in confronto" :key="r.tar.id">
            <th scope="row">{{ t(`piattaforme.${r.tar.piattaforma}`) }}</th>
            <td class="ht-num"><Importo :valore="r.costo.totaleEur" /></td>
          </tr>
        </tbody>
      </table>
      <p v-else class="ht-testo">{{ t('ritiro.confrontoPro') }}</p>
    </Card>
  </div>
</template>
