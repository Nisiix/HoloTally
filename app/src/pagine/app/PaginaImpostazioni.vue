<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { preparaIonic } from '../../servizi/ionic.ts';
import { PREZZI_PRO } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import CampoTesto from '../../componenti/CampoTesto.vue';
import Icona from '../../componenti/Icona.vue';
import SceltaLingua from '../../componenti/SceltaLingua.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { useFormato } from '../../composables/useFormato.ts';
import { useLingua } from '../../composables/useLingua.ts';
import { azzeraPiano, usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { useSessione } from '../../composables/useSessione.ts';
import { useTema, type SceltaTema } from '../../composables/useTema.ts';
import { disiscriviPush, iscriviPush } from '../../composables/push.ts';
import { scaricaFile } from '../../composables/scarica.ts';
import {
  avviaProva,
  esportaDati,
  impostaProForzato,
  leggiPreferenze,
  rimuoviIscrizionePush,
  salvaIscrizionePush,
  salvaPreferenze,
} from '../../servizi/dati.ts';
import { apriCheckout, apriPortale, eliminaAccount, inviaPushDiProva } from '../../servizi/api.ts';
import { ErroreServizio } from '../../servizi/errori.ts';
import type { Preferenze } from '../../servizi/modelli.ts';

const { t } = useI18n();
const router = useRouter();
const avvisi = useAvvisi();
const formato = useFormato();
const { lingua } = useLingua();
const tema = useTema();
const piano = usePiano();
const sessione = useSessione();
const idTema = useId();
const idAiutoProForzato = useId();
preparaIonic();

const preferenze = reactive<Preferenze>({ lingua: 'it', consensoEmail: false, consensoPush: false });
const risorsa = useRisorsa(async () => {
  const [p] = await Promise.all([leggiPreferenze(), piano.carica(true)]);
  Object.assign(preferenze, p);
  return p;
});

// La lingua salvata nel profilo decide la lingua di email e notifiche.
watch(lingua, (nuova) => {
  if (risorsa.stato.value !== 'pronto') return;
  salvaPreferenze({ ...preferenze, lingua: nuova }).catch((e: unknown) => avvisi.errore(e));
});

const occupato = ref<string | null>(null);
const parolaConferma = ref('');
const parola = computed(() => t('impostazioni.eliminaParola'));
const temi: SceltaTema[] = ['light', 'dark', 'sistema'];
const abbonamento = computed(() => piano.abbonamento.value);
const provaAttiva = computed(() => {
  const fino = abbonamento.value?.provaFino;
  return fino && new Date(fino) > new Date() ? fino : null;
});

function statoInterruttore(evento: Event): boolean {
  return (evento as CustomEvent<{ checked: boolean }>).detail.checked;
}

async function esegui(nome: string, azione: () => Promise<void>): Promise<void> {
  occupato.value = nome;
  try {
    await azione();
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    occupato.value = null;
  }
}

function salva(modifiche: Partial<Preferenze>): Promise<void> {
  return esegui('preferenze', async () => {
    await salvaPreferenze({ ...preferenze, ...modifiche, lingua: lingua.value });
    Object.assign(preferenze, modifiche);
    await avvisi.successo(t('impostazioni.salvato'));
  });
}

function cambiaPush(attiva: boolean): Promise<void> {
  return esegui('push', async () => {
    try {
      if (attiva) {
        await salvaIscrizionePush(await iscriviPush());
      } else {
        const endpoint = await disiscriviPush();
        if (endpoint) await rimuoviIscrizionePush(endpoint);
      }
      await salvaPreferenze({ ...preferenze, consensoPush: attiva, lingua: lingua.value });
      preferenze.consensoPush = attiva;
      await avvisi.successo(t('impostazioni.salvato'));
    } catch (e) {
      preferenze.consensoPush = !attiva;
      throw e;
    }
  });
}

function vaiA(url: string): void {
  if (!url.startsWith('https://')) throw new ErroreServizio('errore_interno');
  window.location.assign(url);
}

// Account di test: lo stato mostrato segue il piano caricato; in caso di errore torna a quello salvato.
const proForzato = ref(false);
watch(() => piano.proForzato.value, (valore) => (proForzato.value = valore), { immediate: true });

function cambiaProForzato(valore: boolean): Promise<void> {
  proForzato.value = valore;
  return esegui('proForzato', async () => {
    let salvato = false;
    try {
      await impostaProForzato(valore);
      salvato = true;
      // Il piano ricaricato rende visibili (o nasconde) subito le funzioni Pro in tutta l'app.
      await piano.carica(true);
      await avvisi.successo(t(valore ? 'impostazioni.accountTest.acceso' : 'impostazioni.accountTest.spento'));
    } catch (e) {
      if (!salvato) proForzato.value = !valore;
      throw e;
    }
  });
}

const prova = () =>
  esegui('prova', async () => {
    const fine = await avviaProva();
    await piano.carica(true);
    await avvisi.successo(t('impostazioni.provaAvviata', { data: formato.value.data(fine) }));
  });
const checkout = (intervallo: 'mese' | 'anno') => esegui('checkout', async () => vaiA(await apriCheckout(intervallo)));
const portale = () => esegui('portale', async () => vaiA(await apriPortale()));
const pushProva = () =>
  esegui('pushProva', async () => {
    await inviaPushDiProva();
    await avvisi.successo(t('impostazioni.pushInviata'));
  });
const esporta = () =>
  esegui('esporta', async () => {
    const dati = await esportaDati();
    scaricaFile(`holotally-dati-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(dati, null, 2), 'application/json');
    await avvisi.successo(t('impostazioni.esportato'));
  });
const esci = () =>
  esegui('esci', async () => {
    await sessione.esci();
    azzeraPiano();
    await router.replace('/');
  });
const elimina = () =>
  esegui('elimina', async () => {
    await eliminaAccount();
    sessione.dimentica();
    azzeraPiano();
    await router.replace('/');
    await avvisi.successo(t('impostazioni.eliminato'));
  });
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('impostazioni.titolo') }}</h1>
  </div>

  <Card aria-labelledby="titolo-aspetto">
    <h2 id="titolo-aspetto" class="ht-titolo-card ht-card-testa">{{ t('impostazioni.aspetto') }}</h2>
    <div class="ht-pila">
      <fieldset class="ht-gruppo">
        <legend>{{ t('tema.etichetta') }}</legend>
        <div class="ht-opzioni">
          <label v-for="s in temi" :key="s" class="ht-opzione">
            <input type="radio" :name="idTema" :value="s" :checked="tema.scelta.value === s" @change="tema.imposta(s)" />
            <span>{{ t(`tema.scelte.${s}`) }}</span>
          </label>
        </div>
      </fieldset>
      <SceltaLingua />
    </div>
  </Card>

  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
    <Card aria-labelledby="titolo-avvisi">
      <h2 id="titolo-avvisi" class="ht-titolo-card ht-card-testa">{{ t('impostazioni.avvisi') }}</h2>
      <div class="ht-pila">
        <div>
          <ion-toggle
            :checked="preferenze.consensoEmail"
            :disabled="occupato !== null"
            justify="space-between"
            class="ht-toggle"
            @ionChange="salva({ consensoEmail: statoInterruttore($event) })"
          >{{ t('impostazioni.consensoEmail') }}</ion-toggle>
          <p class="ht-campo__aiuto">{{ t('impostazioni.consensoEmailAiuto') }}</p>
        </div>
        <div>
          <ion-toggle
            :checked="preferenze.consensoPush"
            :disabled="occupato !== null"
            justify="space-between"
            class="ht-toggle"
            @ionChange="cambiaPush(statoInterruttore($event))"
          >{{ t('impostazioni.consensoPush') }}</ion-toggle>
          <p class="ht-campo__aiuto">{{ t('impostazioni.consensoPushAiuto') }}</p>
        </div>
        <div v-if="preferenze.consensoPush">
          <button type="button" class="rc-btn rc-btn--secondary" :disabled="occupato !== null" @click="pushProva">
            {{ t('impostazioni.pushProva') }}
          </button>
        </div>
      </div>
    </Card>

    <Card id="piano" aria-labelledby="titolo-piano">
      <div class="ht-card-testa">
        <h2 id="titolo-piano" class="ht-titolo-card">{{ t('impostazioni.piano') }}</h2>
        <span class="rc-chip" :class="{ 'rc-chip--solid': piano.pro.value }">
          {{ t('impostazioni.pianoAttuale', { piano: piano.pro.value ? t('piani.pro.nome') : t('piani.free.nome') }) }}
        </span>
      </div>
      <div class="ht-pila">
        <p v-if="piano.proForzato.value" class="ht-testo">{{ t('impostazioni.accountTest.attivoNelPiano') }}</p>
        <p v-if="!piano.proAttivo.value && !piano.proForzato.value" class="ht-testo">{{ t('impostazioni.proNonAttivo') }}</p>
        <template v-else-if="piano.proAttivo.value">
          <p v-if="provaAttiva" class="ht-testo">{{ t('impostazioni.provaFino', { data: formato.data(provaAttiva) }) }}</p>
          <p v-else-if="piano.pro.value && abbonamento?.scadenza" class="ht-testo">
            {{ t('impostazioni.rinnovo', { data: formato.data(abbonamento.scadenza) }) }}
          </p>
          <div class="ht-riga-azioni">
            <template v-if="!piano.pro.value || provaAttiva">
              <button type="button" class="rc-btn rc-btn--primary" :disabled="occupato !== null" @click="checkout('anno')">
                {{ t('impostazioni.abbonatiAnno', { prezzo: formato.euro(PREZZI_PRO.annualeEur) }) }}
              </button>
              <button type="button" class="rc-btn rc-btn--secondary" :disabled="occupato !== null" @click="checkout('mese')">
                {{ t('impostazioni.abbonatiMese', { prezzo: formato.euro(PREZZI_PRO.mensileEur) }) }}
              </button>
              <button
                v-if="!abbonamento?.provaUsata"
                type="button"
                class="ht-btn-testo"
                :disabled="occupato !== null"
                @click="prova"
              >
                {{ t('impostazioni.avviaProva', { giorni: PREZZI_PRO.giorniProva }) }}
              </button>
            </template>
            <button
              v-if="abbonamento?.stato"
              type="button"
              class="rc-btn rc-btn--secondary"
              :disabled="occupato !== null"
              @click="portale"
            >
              {{ t('impostazioni.gestisci') }}
            </button>
          </div>
        </template>
      </div>
    </Card>

    <!-- Solo per gli account di test del manutentore (segnati nel database): gli altri utenti non la vedono. -->
    <Card
      v-if="piano.accountTest.value"
      aria-labelledby="titolo-account-test"
      data-test="account-test"
      :aria-busy="occupato === 'proForzato' ? 'true' : undefined"
    >
      <h2 id="titolo-account-test" class="ht-titolo-card ht-card-testa">{{ t('impostazioni.accountTest.titolo') }}</h2>
      <div class="ht-pila">
        <div>
          <ion-toggle
            :checked="proForzato"
            :disabled="occupato !== null"
            :aria-describedby="idAiutoProForzato"
            justify="space-between"
            class="ht-toggle"
            @ionChange="cambiaProForzato(statoInterruttore($event))"
          >{{ t('impostazioni.accountTest.proForzato') }}</ion-toggle>
          <p :id="idAiutoProForzato" class="ht-campo__aiuto">{{ t('impostazioni.accountTest.aiuto') }}</p>
        </div>
      </div>
    </Card>
  </StatoRisorsa>

  <Card aria-labelledby="titolo-dati">
    <h2 id="titolo-dati" class="ht-titolo-card ht-card-testa">{{ t('impostazioni.dati') }}</h2>
    <div class="ht-pila">
      <p class="ht-testo">{{ t('impostazioni.esportaAiuto') }}</p>
      <div>
        <button type="button" class="rc-btn rc-btn--secondary" :disabled="occupato !== null" @click="esporta">
          <Icona nome="download" />{{ t('impostazioni.esporta') }}
        </button>
      </div>
    </div>
  </Card>

  <Card aria-labelledby="titolo-account">
    <h2 id="titolo-account" class="ht-titolo-card ht-card-testa">{{ t('impostazioni.account') }}</h2>
    <div class="ht-pila">
      <p v-if="sessione.email.value" class="ht-testo">{{ t('impostazioni.email', { email: sessione.email.value }) }}</p>
      <div>
        <button type="button" class="rc-btn rc-btn--secondary" :disabled="occupato !== null" @click="esci">
          <Icona nome="esci" />{{ t('impostazioni.esci') }}
        </button>
      </div>
      <details class="ht-pila">
        <summary class="ht-btn-testo ht-btn-distruttivo">{{ t('impostazioni.elimina') }}</summary>
        <form class="ht-modulo" novalidate @submit.prevent="parolaConferma.trim() === parola && elimina()">
          <p class="ht-testo">{{ t('impostazioni.eliminaTesto') }}</p>
          <CampoTesto v-model="parolaConferma" :etichetta="t('impostazioni.eliminaConferma', { parola })" autocomplete="off" />
          <div>
            <button
              type="submit"
              class="rc-btn rc-btn--secondary ht-btn-distruttivo"
              :disabled="parolaConferma.trim() !== parola || occupato !== null"
            >
              <Icona nome="elimina" />{{ t('impostazioni.eliminaAzione') }}
            </button>
          </div>
        </form>
      </details>
    </div>
  </Card>
</template>
