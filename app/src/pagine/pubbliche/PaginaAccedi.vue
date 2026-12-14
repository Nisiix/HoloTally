<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import Card from '../../componenti/Card.vue';
import CampoTesto from '../../componenti/CampoTesto.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { validaCodice, validaEmail } from '../../composables/validazione.ts';
import { destinazioneSicura } from '../../router/guardia.ts';
import { configurazione } from '../../config.ts';
import { codiceDa } from '../../servizi/errori.ts';
import { serviziConfigurati, supabase } from '../../servizi/supabase.ts';

const ATTESA_REINVIO_S = 60;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const avvisi = useAvvisi();
const configurato = serviziConfigurati();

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
    const { error } = await (await supabase()).auth.signInWithOtp({ email: email.value.trim(), options: { shouldCreateUser: true } });
    if (error) throw error;
    passo.value = 'codice';
    avviaAttesa();
    await avvisi.successo(t('accedi.inviato'));
  } catch (e) {
    erroreEmail.value = t(`errori.${codiceDa(e) === 'errore_interno' ? 'troppe_richieste' : codiceDa(e)}`);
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
    const { error } = await (await supabase()).auth.verifyOtp({ email: email.value.trim(), token: codice.value.trim(), type: 'email' });
    if (error) {
      erroreCodice.value = t('accedi.codiceErrato');
      return;
    }
    await avvisi.successo(t('accedi.benvenuto'));
    await router.replace(dopo.value);
  } catch (e) {
    erroreCodice.value = t(`errori.${codiceDa(e)}`);
  } finally {
    inCorso.value = false;
  }
}

async function google(): Promise<void> {
  try {
    const { error } = await (await supabase()).auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${configurazione.urlSito}${dopo.value}` },
    });
    if (error) throw error;
  } catch (e) {
    await avvisi.errore(e);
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

    <StatoVuoto
      v-if="!configurato"
      icona="impostazioni"
      :titolo="t('stati.nonConfigurato.titolo')"
      :testo="t('stati.nonConfigurato.testo')"
    >
      <RouterLink to="/prova" class="rc-btn rc-btn--secondary">{{ t('strumenti.prova') }}</RouterLink>
    </StatoVuoto>

    <Card v-else class="ht-pila ht-stretto">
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
