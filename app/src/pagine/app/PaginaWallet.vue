<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FamigliaIndirizzo } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import CampoTesto from '../../componenti/CampoTesto.vue';
import Icona from '../../componenti/Icona.vue';
import ModuloWallet from '../../componenti/ModuloWallet.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { useFormato } from '../../composables/useFormato.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { collegaConEthereum, collegaConPhantom } from '../../composables/firmaWallet.ts';
import { aggiungiWalletSolaLettura, elencaWallet, rimuoviWallet, rinominaWallet } from '../../servizi/dati.ts';
import type { WalletUtente } from '../../servizi/modelli.ts';

const { t } = useI18n();
const formato = useFormato();
const avvisi = useAvvisi();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    const [wallet] = await Promise.all([elencaWallet(), piano.carica()]);
    return wallet;
  },
  { vuoto: (w) => w.length === 0 },
);

const elenco = computed(() => risorsa.dati.value ?? []);
const massimo = computed(() => piano.regole.value.maxWallet);
const pieno = computed(() => elenco.value.length >= massimo.value);
const inCorso = ref<'firma' | 'aggiungi' | null>(null);
const modulo = ref<InstanceType<typeof ModuloWallet> | null>(null);
const inModifica = ref<string | null>(null);
const nuovoNome = ref('');

async function aggiungi(dati: { famiglia: FamigliaIndirizzo; indirizzo: string; etichetta: string | null }): Promise<void> {
  inCorso.value = 'aggiungi';
  try {
    await aggiungiWalletSolaLettura(dati.famiglia, dati.indirizzo, dati.etichetta);
    modulo.value?.azzera();
    await risorsa.ricarica();
    await avvisi.successo(t('wallet.aggiunto'));
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = null;
  }
}

async function firma(tipo: 'phantom' | 'evm'): Promise<void> {
  inCorso.value = 'firma';
  try {
    await (tipo === 'phantom' ? collegaConPhantom(null) : collegaConEthereum(null));
    await risorsa.ricarica();
    await avvisi.successo(t('wallet.collegato'));
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = null;
  }
}

async function copia(w: WalletUtente): Promise<void> {
  try {
    await navigator.clipboard.writeText(w.indirizzo);
    await avvisi.successo(t('wallet.copiato'));
  } catch (e) {
    await avvisi.errore(e);
  }
}

function modifica(w: WalletUtente): void {
  inModifica.value = w.id;
  nuovoNome.value = w.etichetta ?? '';
}

async function salvaNome(w: WalletUtente): Promise<void> {
  try {
    await rinominaWallet(w.id, nuovoNome.value.trim().slice(0, 40) || null);
    inModifica.value = null;
    await risorsa.ricarica();
    await avvisi.successo(t('wallet.rinominato'));
  } catch (e) {
    await avvisi.errore(e);
  }
}

async function rimuovi(w: WalletUtente): Promise<void> {
  if (!(await avvisi.conferma(t('wallet.rimuoviTitolo'), t('wallet.rimuoviTesto'), t('comuni.rimuovi')))) return;
  try {
    await rimuoviWallet(w.id);
    await risorsa.ricarica();
    await avvisi.successo(t('wallet.rimosso'));
  } catch (e) {
    await avvisi.errore(e);
  }
}
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('wallet.titolo') }}</h1>
    <p v-if="risorsa.stato.value === 'pronto' || risorsa.stato.value === 'vuoto'" class="ht-nota">
      {{ t('wallet.conteggio', { numero: elenco.length, massimo }) }}
    </p>
  </div>
  <p class="ht-avviso" role="note"><Icona nome="scudo" />{{ t('wallet.sicurezza') }}</p>

  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
    <template #vuoto>
      <StatoVuoto icona="wallet" :titolo="t('wallet.vuoto.titolo')" :testo="t('wallet.vuoto.testo')" />
    </template>
    <Card>
      <ul class="ht-elenco">
        <li v-for="w in elenco" :key="w.id">
          <div v-if="inModifica === w.id" class="ht-modulo">
            <CampoTesto v-model="nuovoNome" :etichetta="t('wallet.nome')" :maxlength="40" />
            <div class="ht-riga-azioni">
              <button type="button" class="rc-btn rc-btn--secondary" @click="salvaNome(w)">{{ t('comuni.salva') }}</button>
              <button type="button" class="ht-btn-testo" @click="inModifica = null">{{ t('comuni.annulla') }}</button>
            </div>
          </div>
          <template v-else>
            <div class="ht-elenco__testo">
              <span class="ht-elenco__titolo">{{ w.etichetta ?? t('wallet.senzaNome') }}</span>
              <span class="ht-elenco__sotto">
                <span class="rc-chip">{{ w.stato === 'verificato' ? t('wallet.verificato') : t('wallet.solaLettura') }}</span>
                {{ t(`famiglie.${w.famiglia}`) }} · <span class="ht-indirizzo" :title="w.indirizzo">{{ formato.indirizzo(w.indirizzo) }}</span>
              </span>
            </div>
            <div class="ht-elenco__azioni">
              <button type="button" class="rc-btn rc-btn--icon" :aria-label="t('wallet.copia')" :title="t('wallet.copia')" @click="copia(w)">
                <Icona nome="copia" />
              </button>
              <button type="button" class="rc-btn rc-btn--icon" :aria-label="t('wallet.rinomina')" :title="t('wallet.rinomina')" @click="modifica(w)">
                <Icona nome="modifica" />
              </button>
              <button
                type="button"
                class="rc-btn rc-btn--icon ht-btn-distruttivo"
                :aria-label="t('comuni.rimuovi')"
                :title="t('comuni.rimuovi')"
                @click="rimuovi(w)"
              >
                <Icona nome="elimina" />
              </button>
            </div>
          </template>
        </li>
      </ul>
    </Card>
  </StatoRisorsa>

  <template v-if="risorsa.stato.value === 'pronto' || risorsa.stato.value === 'vuoto'">
    <p v-if="pieno" class="ht-avviso ht-avviso--neutro">
      <Icona nome="info" />{{ t('wallet.limitePiano', { massimo }) }}
      <RouterLink to="/piani">{{ t('comuni.scopriPro') }}</RouterLink>
    </p>
    <div class="ht-griglia ht-griglia--2">
      <Card aria-labelledby="titolo-firma">
        <div class="ht-pila">
          <h2 id="titolo-firma" class="ht-titolo-card">{{ t('wallet.firma.titolo') }}</h2>
          <p class="ht-testo">{{ t('wallet.firma.testo') }}</p>
          <div class="ht-riga-azioni">
            <button type="button" class="rc-btn rc-btn--secondary" :disabled="pieno || inCorso !== null" @click="firma('phantom')">
              <Icona nome="firma" />{{ t('wallet.firma.phantom') }}
            </button>
            <button type="button" class="rc-btn rc-btn--secondary" :disabled="pieno || inCorso !== null" @click="firma('evm')">
              <Icona nome="firma" />{{ t('wallet.firma.evm') }}
            </button>
          </div>
          <p v-if="inCorso === 'firma'" class="ht-nota" role="status">{{ t('wallet.firma.inCorso') }}</p>
        </div>
      </Card>
      <Card aria-labelledby="titolo-aggiungi">
        <div class="ht-pila">
          <h2 id="titolo-aggiungi" class="ht-titolo-card">{{ t('wallet.aggiungi.titolo') }}</h2>
          <p class="ht-testo">{{ t('wallet.aggiungi.testo') }}</p>
          <ModuloWallet ref="modulo" :disabilitato="pieno" :in-corso="inCorso !== null" @aggiungi="aggiungi" />
          <RouterLink to="/guida#indirizzi" class="ht-btn-testo"><Icona nome="guida" />{{ t('wallet.dove') }}</RouterLink>
        </div>
      </Card>
    </div>
  </template>
</template>
