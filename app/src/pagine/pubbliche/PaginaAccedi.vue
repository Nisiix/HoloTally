<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import Card from '../../componenti/Card.vue';
import CampoTesto from '../../componenti/CampoTesto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { validaCodice, validaEmail } from '../../composables/validazione.ts';
import { destinazioneSicura } from '../../router/guardia.ts';
import { ricaricaSessione, statoSessione } from '../../composables/useSessione.ts';
import { accediConGoogle, inviaCodice as inviaCodiceEmail, verificaCodice } from '../../servizi/auth.ts';
import { codiceDa } from '../../servizi/errori.ts';

const ATTESA_REINVIO_S = 60;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const avvisi = useAvvisi();

const passo = ref<'email' | 'codice'>('email');
const email = ref('');
const codice = ref('');
const erroreEmail = ref<string | null>(null);
const erroreCodice = ref<string | null>(null);
const inCorso = ref(false);
const attesa = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;

const dopo = computed(() => destinazioneSicura(route.query.dopo));

function avviaAttesa(): void {
  attesa.value = ATTESA_REINVIO_S;
  clearInterval(timer);
  timer = setInterval(() => {
    attesa.value -= 1;
    if (attesa.value <= 0) clearInterval(timer);
  }, 1000);
}
onBeforeUnmount(() => clearInterval(timer));

async function inviaCodice(): Promise<void> {
  if (!validaEmail(email.value)) {
    erroreEmail.value = t('validazione.emailNonValida');
    return;
  }
  erroreEmail.value = null;
  inCorso.value = true;
  try {
    await inviaCodiceEmail(email.value.trim());
    passo.value = 'codice';
    avviaAttesa();
    await avvisi.successo(t('accedi.inviato'));
  } catch (e) {
    erroreEmail.value = t(`errori.${codiceDa(e)}`);
  } finally {
    inCorso.value = false;
  }
}

async function verifica(): Promise<void> {
  if (!validaCodice(codice.value)) {
    erroreCodice.value = t('validazione.codiceNonValido');
    return;
  }
  erroreCodice.value = null;
  inCorso.value = true;
  try {
    await verificaCodice(email.value.trim(), codice.value.trim());
    // Il cookie di sessione è impostato: la guardia del router deve vedere l'utente dentro.
    await ricaricaSessione();
    if (!statoSessione().idUtente) {
      erroreCodice.value = t('errori.non_autenticato');
      return;
    }
    await avvisi.successo(t('accedi.benvenuto'));
    await router.replace(dopo.value);
  } catch (e) {
    const codiceErrore = codiceDa(e);
    erroreCodice.value = codiceErrore === 'codice_non_valido' ? t('accedi.codiceErrato') : t(`errori.${codiceErrore}`);
  } finally {
    inCorso.value = false;
  }
}

/** Percorso nel sito (con l'eventuale sottocartella di pubblicazione) per i ritorni da Google. */
function nelSito(percorso: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/+$/, '')}${percorso}`;
}

async function google(): Promise<void> {
  inCorso.value = true;
  try {
    // Il client porta il browser su Google; al ritorno il cookie di sessione è già impostato.
    await accediConGoogle(nelSito(dopo.value), nelSito('/accedi'));
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = false;
  }
}

function cambiaEmail(): void {
  passo.value = 'email';
  codice.value = '';
  erroreCodice.value = null;
}
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('accedi.titolo') }}</h1>
      <p class="ht-intro">{{ t('accedi.intro') }}</p>
    </div>

    <Card class="ht-pila ht-stretto">
      <form v-if="passo === 'email'" class="ht-modulo" novalidate @submit.prevent="inviaCodice">
        <CampoTesto
          v-model="email"
          :etichetta="t('accedi.email')"
          tipo="email"
          autocomplete="email"
          inputmode="email"
          :errore="erroreEmail"
        />
        <button type="submit" class="rc-btn rc-btn--primary" :disabled="inCorso">{{ t('accedi.invia') }}</button>
        <p class="ht-nota" aria-hidden="true">{{ t('accedi.oppure') }}</p>
        <button type="button" class="rc-btn rc-btn--secondary" :disabled="inCorso" @click="google">{{ t('accedi.google') }}</button>
      </form>

      <form v-else class="ht-modulo" novalidate @submit.prevent="verifica">
        <p class="ht-testo" role="status">{{ t('accedi.codiceInviato', { email: email.trim() }) }}</p>
        <CampoTesto
          v-model="codice"
          :etichetta="t('accedi.codice')"
          autocomplete="one-time-code"
          inputmode="numeric"
          :maxlength="6"
          :errore="erroreCodice"
        />
        <button type="submit" class="rc-btn rc-btn--primary" :disabled="inCorso">{{ t('accedi.verifica') }}</button>
        <div class="ht-riga-azioni">
          <button type="button" class="ht-btn-testo" :disabled="attesa > 0 || inCorso" @click="inviaCodice">
            {{ attesa > 0 ? t('accedi.reinviaTra', { secondi: attesa }) : t('accedi.reinvia') }}
          </button>
          <button type="button" class="ht-btn-testo" @click="cambiaEmail">{{ t('accedi.cambiaEmail') }}</button>
        </div>
      </form>

      <p class="ht-nota">
        {{ t('accedi.consenso') }}
        <RouterLink to="/termini">{{ t('piede.termini') }}</RouterLink> ·
        <RouterLink to="/privacy">{{ t('piede.privacy') }}</RouterLink>
      </p>
    </Card>
  </div>
</template>
