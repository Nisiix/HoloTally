<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { costoRitiro, type CostoRitiro, type Piattaforma, type TariffaRitiro } from '@holotally/core';
import AvvisoPro from '../../componenti/AvvisoPro.vue';
import Card from '../../componenti/Card.vue';
import CampoTesto from '../../componenti/CampoTesto.vue';
import ConfrontoRitiroVoci from '../../componenti/ConfrontoRitiroVoci.vue';
import Icona from '../../componenti/Icona.vue';
import Importo from '../../componenti/Importo.vue';
import ModuloCartaRitiro from '../../componenti/ModuloCartaRitiro.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { useFormato } from '../../composables/useFormato.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { avviaSessione, statoSessione, useSessione } from '../../composables/useSessione.ts';
import { leggiImporto } from '../../composables/validazione.ts';
import {
  aggiornaCartaRitiro,
  confrontaRitiro,
  confrontoCartaRitiro,
  elencaCarteRitiro,
  eliminaCartaRitiro,
  leggiTariffe,
  salvaCartaRitiro,
  type DatiCartaRitiro,
} from '../../servizi/dati.ts';
import type { CartaRitiro } from '../../servizi/modelli.ts';

const MANUALE = 'manuale';
const { t } = useI18n();
const formato = useFormato();
const avvisi = useAvvisi();
const { autenticato } = useSessione();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    await avviaSessione();
    if (statoSessione().idUtente !== null) await piano.carica().catch(() => undefined);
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
const voci = ['spedizione', 'commissioni', 'sdoganamento', 'dazio', 'iva'] as const;
const chiaviCosto: Record<(typeof voci)[number], keyof CostoRitiro> = {
  spedizione: 'spedizioneEur',
  commissioni: 'commissioniEur',
  sdoganamento: 'sdoganamentoEur',
  dazio: 'dazioEur',
  iva: 'ivaEur',
};

// ── Confronto tra piattaforme (Pro): lo calcola l'API, con le tariffe pubblicate e l'ordine fisso ──

const valoreConfrontato = ref<number | null>(null);
const confronto = useRisorsa(() => confrontaRitiro(valoreConfrontato.value ?? 0), { immediata: false });

function confronta(): void {
  if (valore.value === null) return;
  valoreConfrontato.value = valore.value;
  void confronto.ricarica();
}

// ── Carte salvate: elenco ed eliminazione in ogni piano; aggiunta, modifica e confronto nel Pro ──

const salvate = useRisorsa(
  async () => {
    await avviaSessione();
    if (statoSessione().idUtente === null) return null;
    const [elenco] = await Promise.all([elencaCarteRitiro(), piano.carica()]);
    return elenco;
  },
  { vuoto: (d) => d !== null && d.length === 0 },
);
const elencoSalvate = computed(() => salvate.dati.value ?? []);
/** Nel Free la sezione compare solo se restano carte salvate da togliere. */
const mostraSalvate = computed(() => {
  if (!autenticato.value) return false;
  const stato = salvate.stato.value;
  if (stato === 'caricamento' || stato === 'errore') return true;
  return salvate.dati.value !== null && (stato === 'pronto' || piano.pro.value);
});
const inModifica = ref<CartaRitiro | null>(null);
const versioneModulo = ref(0);
const salvataggio = ref(false);

async function salvaCarta(d: DatiCartaRitiro): Promise<void> {
  salvataggio.value = true;
  try {
    if (inModifica.value) await aggiornaCartaRitiro(inModifica.value.id, d);
    else await salvaCartaRitiro(d);
    inModifica.value = null;
    versioneModulo.value += 1;
    await salvate.ricarica();
    await avvisi.successo(t('ritiro.salvate.salvata'));
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    salvataggio.value = false;
  }
}

async function eliminaCarta(c: CartaRitiro): Promise<void> {
  if (!(await avvisi.conferma(t('ritiro.salvate.eliminaTitolo'), t('ritiro.salvate.eliminaTesto'), t('comuni.elimina')))) return;
  try {
    await eliminaCartaRitiro(c.id);
    if (inModifica.value?.id === c.id) inModifica.value = null;
    if (aperta.value === c.id) aperta.value = null;
    await salvate.ricarica();
    await avvisi.successo(t('ritiro.salvate.eliminata'));
  } catch (e) {
    await avvisi.errore(e);
  }
}

const aperta = ref<string | null>(null);
const confrontoSalvata = useRisorsa(() => confrontoCartaRitiro(aperta.value ?? ''), { immediata: false });

function alternaConfronto(c: CartaRitiro): void {
  if (aperta.value === c.id) {
    aperta.value = null;
    return;
  }
  aperta.value = c.id;
  void confrontoSalvata.ricarica();
}

function nomeSalvata(c: CartaRitiro): string {
  return c.etichetta ?? c.nome ?? t('carta.titoloSenzaNome');
}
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
      <Card :aria-label="t('ritiro.titolo')" data-test="calcolatore">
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

    <Card aria-labelledby="titolo-confronto" data-test="confronto">
      <div class="ht-card-testa">
        <h2 id="titolo-confronto" class="ht-titolo-card">{{ t('ritiro.confronto') }}</h2>
        <span class="rc-chip rc-chip--solid">{{ t('comuni.pro') }}</span>
      </div>
      <div v-if="autenticato && piano.pro.value" class="ht-pila">
        <div class="ht-riga-azioni">
          <button type="button" class="rc-btn rc-btn--secondary" data-test="confronta" :disabled="valore === null" @click="confronta">
            {{ t('ritiro.confronta') }}
          </button>
          <span v-if="valoreConfrontato === null" class="ht-nota">{{ t('ritiro.confrontoIstruzioni') }}</span>
        </div>
        <div v-if="valoreConfrontato !== null" aria-live="polite">
          <StatoRisorsa :stato="confronto.stato.value" :errore="confronto.errore.value" @riprova="confronto.ricarica">
            <ConfrontoRitiroVoci v-if="confronto.dati.value" :confronto="confronto.dati.value" />
          </StatoRisorsa>
        </div>
      </div>
      <AvvisoPro v-else :testo="t('ritiro.confrontoPro')" />
    </Card>

    <Card v-if="mostraSalvate" aria-labelledby="titolo-salvate" data-test="carte-salvate">
      <div class="ht-card-testa">
        <h2 id="titolo-salvate" class="ht-titolo-card">{{ t('ritiro.salvate.titolo') }}</h2>
        <span v-if="piano.pro.value && salvate.stato.value === 'pronto'" class="ht-nota" data-test="conteggio-salvate">
          {{ t('seguiti.conteggio', { numero: elencoSalvate.length, massimo: piano.regole.value.maxCarteRitiro }) }}
        </span>
      </div>
      <div class="ht-pila">
        <StatoRisorsa :stato="salvate.stato.value" :errore="salvate.errore.value" @riprova="salvate.ricarica">
          <template #vuoto>
            <StatoVuoto icona="spedizione" :titolo="t('ritiro.salvate.vuoto.titolo')" :testo="t('ritiro.salvate.vuoto.testo')" />
          </template>
          <p v-if="!piano.pro.value" class="ht-avviso ht-avviso--neutro"><Icona nome="info" />{{ t('ritiro.salvate.freeNota') }}</p>
          <ul class="ht-elenco">
            <li v-for="c in elencoSalvate" :key="c.id" data-test="carta-salvata">
              <div class="ht-elenco__testo ht-cresce">
                <span class="ht-elenco__titolo">{{ nomeSalvata(c) }}</span>
                <span v-if="c.cartaId !== null && c.nome" class="ht-elenco__sotto">{{ t('ritiro.salvate.collegata', { nome: c.nome }) }}</span>
                <span class="ht-elenco__sotto">{{ t('ritiro.salvate.valore', { valore: formato.euro(c.valoreEur) }) }}</span>
              </div>
              <div class="ht-elenco__azioni">
                <button
                  v-if="piano.pro.value"
                  type="button"
                  class="ht-btn-testo"
                  data-test="confronta-salvata"
                  :aria-expanded="aperta === c.id ? 'true' : 'false'"
                  :aria-controls="`confronto-${c.id}`"
                  @click="alternaConfronto(c)"
                >
                  {{ aperta === c.id ? t('ritiro.salvate.nascondi') : t('ritiro.salvate.confronta') }}
                </button>
                <button
                  v-if="piano.pro.value"
                  type="button"
                  class="rc-btn rc-btn--icon"
                  data-test="modifica"
                  :aria-label="`${t('comuni.modifica')}: ${nomeSalvata(c)}`"
                  :title="t('comuni.modifica')"
                  @click="inModifica = c"
                >
                  <Icona nome="modifica" />
                </button>
                <button
                  type="button"
                  class="rc-btn rc-btn--icon ht-btn-distruttivo"
                  data-test="elimina"
                  :aria-label="`${t('comuni.elimina')}: ${nomeSalvata(c)}`"
                  :title="t('comuni.elimina')"
                  @click="eliminaCarta(c)"
                >
                  <Icona nome="elimina" />
                </button>
              </div>
              <div v-if="aperta === c.id" :id="`confronto-${c.id}`" class="ht-confronto-salvata" aria-live="polite">
                <StatoRisorsa :stato="confrontoSalvata.stato.value" :errore="confrontoSalvata.errore.value" @riprova="confrontoSalvata.ricarica">
                  <ConfrontoRitiroVoci v-if="confrontoSalvata.dati.value" :confronto="confrontoSalvata.dati.value" />
                </StatoRisorsa>
              </div>
            </li>
          </ul>
        </StatoRisorsa>

        <div v-if="piano.pro.value && (salvate.stato.value === 'pronto' || salvate.stato.value === 'vuoto')" class="ht-pila">
          <h3 class="ht-titolo-card">{{ inModifica ? t('ritiro.salvate.modifica') : t('ritiro.salvate.nuova') }}</h3>
          <ModuloCartaRitiro :key="versioneModulo" :carta="inModifica" :in-corso="salvataggio" @salva="salvaCarta" @annulla="inModifica = null" />
        </div>
      </div>
    </Card>
  </div>
</template>
