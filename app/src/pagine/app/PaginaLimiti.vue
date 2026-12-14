<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { inizioPeriodo, type Limite } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import BarraLimite from '../../componenti/BarraLimite.vue';
import Icona from '../../componenti/Icona.vue';
import ModuloLimite from '../../componenti/ModuloLimite.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { valutaLimiti } from '../../composables/limiti.ts';
import {
  aggiornaLimite,
  creaLimite,
  elencaLimiti,
  eliminaLimite,
  leggiCambi,
  leggiMovimenti,
  type DatiLimite,
} from '../../servizi/dati.ts';

const { t } = useI18n();
const avvisi = useAvvisi();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    const ora = new Date();
    const dal = new Date(Math.min(inizioPeriodo('mese', ora).getTime(), inizioPeriodo('settimana', ora).getTime())).toISOString();
    const [limiti, movimenti] = await Promise.all([elencaLimiti(), leggiMovimenti(dal), piano.carica()]);
    const cambi = movimenti.length > 0 ? await leggiCambi(dal) : new Map<string, number>();
    return valutaLimiti(limiti, movimenti, cambi, ora);
  },
  { vuoto: (l) => l.length === 0 },
);

const elenco = computed(() => risorsa.dati.value ?? []);
const inModifica = ref<Limite | null>(null);
const inCorso = ref(false);
const puoCreare = computed(() => elenco.value.length < piano.regole.value.maxLimiti);
const mostraModulo = computed(() => inModifica.value !== null || puoCreare.value);

async function salva(dati: DatiLimite): Promise<void> {
  inCorso.value = true;
  try {
    if (inModifica.value) await aggiornaLimite(inModifica.value.id, dati);
    else await creaLimite(dati);
    inModifica.value = null;
    await risorsa.ricarica();
    await avvisi.successo(t('limiti.salvato'));
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = false;
  }
}

async function alternaAttivo(l: Limite): Promise<void> {
  try {
    await aggiornaLimite(l.id, { ...l, attivo: !l.attivo });
    await risorsa.ricarica();
    await avvisi.successo(t('limiti.salvato'));
  } catch (e) {
    await avvisi.errore(e);
  }
}

async function elimina(l: Limite): Promise<void> {
  if (!(await avvisi.conferma(t('limiti.eliminaTitolo'), t('limiti.eliminaTesto'), t('comuni.elimina')))) return;
  try {
    await eliminaLimite(l.id);
    if (inModifica.value?.id === l.id) inModifica.value = null;
    await risorsa.ricarica();
    await avvisi.successo(t('limiti.eliminato'));
  } catch (e) {
    await avvisi.errore(e);
  }
}
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('limiti.titolo') }}</h1>
    <p class="ht-intro">{{ t('limiti.intro') }}</p>
  </div>

  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
    <template #vuoto>
      <StatoVuoto icona="limite" :titolo="t('limiti.vuoto.titolo')" :testo="t('limiti.vuoto.testo')" />
    </template>
    <Card>
      <ul class="ht-elenco">
        <li v-for="v in elenco" :key="v.limite.id">
          <div class="ht-pila ht-cresce">
            <BarraLimite :valutato="v" />
            <span class="ht-nota">{{ t(`canali.${v.limite.canale}`) }}</span>
          </div>
          <div class="ht-elenco__azioni">
            <label class="ht-casella">
              <input type="checkbox" :checked="v.limite.attivo" @change="alternaAttivo(v.limite)" />{{ t('limiti.attivo') }}
            </label>
            <button type="button" class="rc-btn rc-btn--icon" :aria-label="t('comuni.modifica')" :title="t('comuni.modifica')" @click="inModifica = v.limite">
              <Icona nome="modifica" />
            </button>
            <button type="button" class="rc-btn rc-btn--icon ht-btn-distruttivo" :aria-label="t('comuni.elimina')" :title="t('comuni.elimina')" @click="elimina(v.limite)">
              <Icona nome="elimina" />
            </button>
          </div>
        </li>
      </ul>
    </Card>
  </StatoRisorsa>

  <template v-if="risorsa.stato.value === 'pronto' || risorsa.stato.value === 'vuoto'">
    <Card v-if="mostraModulo" aria-labelledby="titolo-modulo-limite">
      <h2 id="titolo-modulo-limite" class="ht-titolo-card ht-card-testa">{{ inModifica ? t('limiti.modifica') : t('limiti.nuovo') }}</h2>
      <ModuloLimite :limite="inModifica" :regole="piano.regole.value" :in-corso="inCorso" @salva="salva" @annulla="inModifica = null" />
    </Card>
    <p v-if="!piano.pro.value" class="ht-avviso ht-avviso--neutro">
      <Icona nome="info" />{{ t('limiti.freeNota') }}
    </p>
  </template>
</template>
