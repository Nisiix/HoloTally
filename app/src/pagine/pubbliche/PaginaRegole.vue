<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { usdcAMicro } from '@holotally/core';
import AvvisoPro from '../../componenti/AvvisoPro.vue';
import Card from '../../componenti/Card.vue';
import Icona from '../../componenti/Icona.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { useFormato } from '../../composables/useFormato.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { avviaSessione, statoSessione } from '../../composables/useSessione.ts';
import { differenzeRegole, raggruppaRegole, type CampoRegola, type PackConVersioni } from '../../composables/regole.ts';
import { elencaPackSeguiti, leggiRegole, seguiPack, smettiDiSeguirePack } from '../../servizi/dati.ts';
import type { RegolaPack } from '../../servizi/modelli.ts';

const { t } = useI18n();
const route = useRoute();
const avvisi = useAvvisi();
const formato = useFormato();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    await avviaSessione();
    if (statoSessione().idUtente !== null) await piano.carica().catch(() => undefined);
    return raggruppaRegole(await leggiRegole());
  },
  { vuoto: (g) => g.length === 0 },
);

/** Pack seguiti dall'utente (chiavi `piattaforma:slug`); null senza accesso. */
const seguiti = useRisorsa(async () => {
  await avviaSessione();
  if (statoSessione().idUtente === null) return null;
  const [elenco] = await Promise.all([elencaPackSeguiti(), piano.carica()]);
  return new Set(elenco.map((p) => `${p.piattaforma}:${p.packSlug}`));
});
const chiaviSeguite = ref(new Set<string>());
watch(seguiti.dati, (d) => (chiaviSeguite.value = new Set(d ?? [])));
const conAccesso = computed(() => seguiti.stato.value === 'pronto' && seguiti.dati.value !== null);
const inCorso = ref<string | null>(null);

/** Id della scheda di un pack: il link "Vedi le regole" di Carte e pack seguiti porta qui. */
function idPack(g: PackConVersioni): string {
  return `pack-${g.piattaforma}-${g.packSlug}`;
}

async function alternaSegui(g: PackConVersioni): Promise<void> {
  const seguito = chiaviSeguite.value.has(g.chiave);
  // Nel Free smettere di seguire non si può annullare (seguire è Pro): prima si chiede conferma.
  if (seguito && !piano.pro.value) {
    if (!(await avvisi.conferma(t('seguiti.pack.rimuoviTitolo'), t('seguiti.pack.rimuoviTesto'), t('seguiti.nonSeguire')))) return;
  }
  inCorso.value = g.chiave;
  try {
    if (seguito) await smettiDiSeguirePack(g.piattaforma, g.packSlug);
    else await seguiPack(g.piattaforma, g.packSlug);
    const nuove = new Set(chiaviSeguite.value);
    if (seguito) nuove.delete(g.chiave);
    else nuove.add(g.chiave);
    chiaviSeguite.value = nuove;
    await avvisi.successo(seguito ? t('seguiti.pack.rimosso') : t('seguiti.pack.seguito'));
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = null;
  }
}

// Le schede arrivano dopo il caricamento: lo scorrimento all'ancora (#pack-…) si fa quando ci sono.
watch(
  () => risorsa.stato.value,
  async (stato) => {
    if (stato !== 'pronto' || !route.hash || typeof document === 'undefined') return;
    await nextTick();
    document.getElementById(decodeURIComponent(route.hash.slice(1)))?.scrollIntoView?.();
  },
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
    <AvvisoPro v-if="conAccesso && !piano.pro.value" :testo="t('seguiti.pack.pro')" />
    <p v-if="seguiti.stato.value === 'errore'" class="ht-nota" data-test="segui-errore" role="alert">
      {{ t('seguiti.erroreLettura') }}
      <button type="button" class="ht-btn-testo" @click="seguiti.ricarica">{{ t('stati.riprova') }}</button>
    </p>
    <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="5" @riprova="risorsa.ricarica">
      <template #vuoto>
        <StatoVuoto icona="regole" :titolo="t('regole.vuoto.titolo')" :testo="t('regole.vuoto.testo')" />
      </template>
      <div class="ht-griglia ht-griglia--2">
        <Card v-for="g in risorsa.dati.value ?? []" :id="idPack(g)" :key="g.chiave" :aria-label="g.nome">
          <div class="ht-card-testa">
            <h2 class="ht-titolo-card">{{ g.nome }}</h2>
            <span class="rc-chip">{{ t(`piattaforme.${g.piattaforma}`) }}</span>
          </div>
          <div v-if="conAccesso && (piano.pro.value || chiaviSeguite.has(g.chiave))" class="ht-riga-azioni ht-segui-pack">
            <button
              type="button"
              class="rc-btn rc-btn--secondary"
              data-test="segui-pack"
              :disabled="inCorso === g.chiave"
              @click="alternaSegui(g)"
            >
              <Icona :nome="chiaviSeguite.has(g.chiave) ? 'chiudi' : 'seguiti'" />{{ chiaviSeguite.has(g.chiave) ? t('seguiti.nonSeguire') : t('seguiti.segui') }}
            </button>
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
