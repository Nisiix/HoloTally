<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { usdcAMicro } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useFormato } from '../../composables/useFormato.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useSessione } from '../../composables/useSessione.ts';
import { differenzeRegole, raggruppaRegole, type CampoRegola } from '../../composables/regole.ts';
import { leggiRegole } from '../../servizi/dati.ts';
import type { RegolaPack } from '../../servizi/modelli.ts';

const { t } = useI18n();
const formato = useFormato();
const { autenticato } = useSessione();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    if (autenticato.value) await piano.carica().catch(() => undefined);
    return raggruppaRegole(await leggiRegole());
  },
  { vuoto: (g) => g.length === 0 },
);

function valoreCampo(r: RegolaPack, campo: CampoRegola): string {
  if (campo === 'prezzo') return r.prezzoMicro !== null ? formato.value.usdc(r.prezzoMicro) : '—';
  if (campo === 'quotaBuyback') return r.quotaBuyback !== null ? formato.value.percentuale(r.quotaBuyback) : '—';
  if (campo === 'finestraBuyback') return r.finestraBuyback ?? '—';
  return '';
}

function fascia(min: number, max: number | null): string {
  const da = formato.value.usdc(usdcAMicro(min));
  return max === null ? t('regole.fasciaAperta', { min: da }) : t('regole.fascia', { min: da, max: formato.value.usdc(usdcAMicro(max)) });
}
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('regole.titolo') }}</h1>
      <p class="ht-intro">{{ t('regole.intro') }}</p>
    </div>
    <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="5" @riprova="risorsa.ricarica">
      <template #vuoto>
        <StatoVuoto icona="regole" :titolo="t('regole.vuoto.titolo')" :testo="t('regole.vuoto.testo')" />
      </template>
      <div class="ht-griglia ht-griglia--2">
        <Card v-for="g in risorsa.dati.value ?? []" :key="g.chiave" :aria-label="g.nome">
          <div class="ht-card-testa">
            <h2 class="ht-titolo-card">{{ g.nome }}</h2>
            <span class="rc-chip">{{ t(`piattaforme.${g.piattaforma}`) }}</span>
          </div>
          <div v-if="g.versioni[0]" class="ht-pila">
            <dl class="ht-documento__voci">
              <div><dt>{{ t('regole.prezzo') }}</dt><dd>{{ valoreCampo(g.versioni[0], 'prezzo') }}</dd></div>
              <div><dt>{{ t('regole.buyback') }}</dt><dd>{{ valoreCampo(g.versioni[0], 'quotaBuyback') }}</dd></div>
              <div v-if="g.versioni[0].finestraBuyback"><dt>{{ t('regole.finestra') }}</dt><dd>{{ g.versioni[0].finestraBuyback }}</dd></div>
            </dl>
            <details v-if="g.versioni[0].fasce">
              <summary class="ht-btn-testo">{{ t('regole.distribuzione') }}</summary>
              <table class="ht-tabella">
                <tbody>
                  <tr v-for="f in g.versioni[0].fasce" :key="f.minUsd">
                    <th scope="row">{{ fascia(f.minUsd, f.maxUsd) }}</th>
                    <td class="ht-num">{{ formato.percentuale(f.probabilita) }}</td>
                  </tr>
                </tbody>
              </table>
            </details>
            <p class="ht-nota">
              {{ t('regole.ultimaModifica', { data: formato.data(g.versioni[0].lettoIl) }) }}
              <template v-if="g.versioni[0].fonte"> · {{ t('comuni.fonte', { fonte: g.versioni[0].fonte }) }}</template>
            </p>
            <template v-if="g.versioni.length > 1">
              <details v-if="piano.pro.value">
                <summary class="ht-btn-testo">{{ t('regole.versioni', { numero: g.versioni.length }) }}</summary>
                <ol class="ht-elenco">
                  <li v-for="(v, i) in g.versioni" :key="v.id">
                    <div class="ht-elenco__testo">
                      <span class="ht-elenco__titolo">{{ formato.data(v.lettoIl) }}</span>
                      <template v-if="g.versioni[i + 1]">
                        <span class="ht-elenco__sotto">{{ t('regole.differenze') }}:</span>
                        <span v-for="c in differenzeRegole(v, g.versioni[i + 1]!)" :key="c" class="ht-elenco__sotto">
                          {{ t(`regole.campi.${c}`) }}<template v-if="c !== 'distribuzione'">: {{ valoreCampo(g.versioni[i + 1]!, c) }} → {{ valoreCampo(v, c) }}</template>
                        </span>
                        <span v-if="differenzeRegole(v, g.versioni[i + 1]!).length === 0" class="ht-elenco__sotto">{{ t('regole.nessunaDifferenza') }}</span>
                      </template>
                    </div>
                  </li>
                </ol>
              </details>
              <p v-else class="ht-nota">
                <span class="rc-chip rc-chip--solid">{{ t('comuni.pro') }}</span> {{ t('regole.versioniPro') }}
              </p>
            </template>
          </div>
        </Card>
      </div>
    </StatoRisorsa>
  </div>
</template>
