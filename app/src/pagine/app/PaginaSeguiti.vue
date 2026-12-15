<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AvvisoPro from '../../componenti/AvvisoPro.vue';
import Card from '../../componenti/Card.vue';
import Icona from '../../componenti/Icona.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import VoceCartaSeguita from '../../componenti/VoceCartaSeguita.vue';
import { useAvvisi } from '../../composables/useAvvisi.ts';
import { useFormato } from '../../composables/useFormato.ts';
import { usePiano } from '../../composables/usePiano.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import {
  elencaCarteSeguite,
  elencaPackSeguiti,
  impostaSogliaCarta,
  smettiDiSeguireCarta,
  smettiDiSeguirePack,
} from '../../servizi/dati.ts';
import type { CartaSeguita, PackSeguito } from '../../servizi/modelli.ts';

/**
 * Carte e pack seguiti (Pro). Gli avvisi di email e push portano qui. Elenco ed eliminazione
 * restano disponibili in ogni piano, così chi torna al Free vede e toglie ciò che seguiva.
 */
const { t } = useI18n();
const avvisi = useAvvisi();
const formato = useFormato();
const piano = usePiano();

const risorsa = useRisorsa(
  async () => {
    const [carte, pack] = await Promise.all([elencaCarteSeguite(), elencaPackSeguiti(), piano.carica()]);
    return { carte, pack };
  },
  { vuoto: (d) => d.carte.length === 0 && d.pack.length === 0 },
);

const carte = computed(() => risorsa.dati.value?.carte ?? []);
const pack = computed(() => risorsa.dati.value?.pack ?? []);
const pro = computed(() => piano.pro.value);
const inCorso = ref<string | null>(null);

/** Id dell'elemento nelle Regole dei pack (PaginaRegole), per arrivare alla scheda giusta. */
function ancoraPack(p: PackSeguito): string {
  return `#pack-${p.piattaforma}-${p.packSlug}`;
}

async function esegui(chiave: string, azione: () => Promise<void>, messaggio: string): Promise<void> {
  inCorso.value = chiave;
  try {
    await azione();
    await risorsa.ricarica();
    await avvisi.successo(messaggio);
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = null;
  }
}

function cambiaSoglia(c: CartaSeguita, soglia: number | null): Promise<void> {
  return esegui(`carta-${c.cartaId}`, () => impostaSogliaCarta(c.cartaId, soglia), t('seguiti.soglia.salvata'));
}

async function rimuoviCarta(c: CartaSeguita): Promise<void> {
  if (!(await avvisi.conferma(t('seguiti.carte.rimuoviTitolo'), t('seguiti.carte.rimuoviTesto'), t('seguiti.nonSeguire')))) return;
  await esegui(`carta-${c.cartaId}`, () => smettiDiSeguireCarta(c.cartaId), t('seguiti.carte.rimossa'));
}

async function rimuoviPack(p: PackSeguito): Promise<void> {
  if (!(await avvisi.conferma(t('seguiti.pack.rimuoviTitolo'), t('seguiti.pack.rimuoviTesto'), t('seguiti.nonSeguire')))) return;
  await esegui(`pack-${p.piattaforma}-${p.packSlug}`, () => smettiDiSeguirePack(p.piattaforma, p.packSlug), t('seguiti.pack.rimosso'));
}
</script>

<template>
  <div class="ht-testa-pagina">
    <h1 class="ht-titolo-pagina">{{ t('seguiti.titolo') }}</h1>
    <p class="ht-intro">{{ t('seguiti.intro') }}</p>
  </div>

  <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="5" @riprova="risorsa.ricarica">
    <template #vuoto>
      <AvvisoPro v-if="!pro" :testo="t('seguiti.proTesto')" />
      <StatoVuoto icona="seguiti" :titolo="t('seguiti.vuoto.titolo')" :testo="t('seguiti.vuoto.testo')">
        <RouterLink to="/certificato" class="rc-btn rc-btn--secondary">{{ t('strumenti.certificato') }}</RouterLink>
        <RouterLink to="/regole" class="rc-btn rc-btn--secondary">{{ t('regole.titolo') }}</RouterLink>
      </StatoVuoto>
    </template>

    <AvvisoPro v-if="!pro" :testo="t('seguiti.proTesto')" />
    <p v-else class="ht-avviso ht-avviso--neutro">
      <Icona nome="info" />
      <span>{{ t('seguiti.canali') }} <RouterLink to="/app/impostazioni">{{ t('nav.impostazioni') }}</RouterLink></span>
    </p>

    <Card aria-labelledby="titolo-carte-seguite">
      <div class="ht-card-testa">
        <h2 id="titolo-carte-seguite" class="ht-titolo-card">{{ t('seguiti.carte.titolo') }}</h2>
        <span v-if="pro" class="ht-nota" data-test="conteggio-carte">
          {{ t('seguiti.conteggio', { numero: carte.length, massimo: piano.regole.value.maxCarteSeguite }) }}
        </span>
      </div>
      <p v-if="carte.length === 0" class="ht-testo">{{ t('seguiti.carte.nessuna') }}</p>
      <ul v-else class="ht-elenco">
        <li v-for="c in carte" :key="c.cartaId" data-test="carta-seguita">
          <VoceCartaSeguita
            class="ht-cresce"
            :voce="c"
            :modificabile="pro"
            :in-corso="inCorso === `carta-${c.cartaId}`"
            @soglia="cambiaSoglia(c, $event)"
            @rimuovi="rimuoviCarta(c)"
          />
        </li>
      </ul>
      <p class="ht-nota">
        {{ t('seguiti.prezzi.limiti') }}
        <RouterLink to="/guida#differenze-prezzo">{{ t('comuni.comeFunziona') }}</RouterLink>
      </p>
    </Card>

    <Card aria-labelledby="titolo-pack-seguiti">
      <div class="ht-card-testa">
        <h2 id="titolo-pack-seguiti" class="ht-titolo-card">{{ t('seguiti.pack.titolo') }}</h2>
        <span v-if="pro" class="ht-nota" data-test="conteggio-pack">
          {{ t('seguiti.conteggio', { numero: pack.length, massimo: piano.regole.value.maxPackSeguiti }) }}
        </span>
      </div>
      <p v-if="pack.length === 0" class="ht-testo">{{ t('seguiti.pack.nessuno') }}</p>
      <ul v-else class="ht-elenco">
        <li v-for="p in pack" :key="`${p.piattaforma}:${p.packSlug}`" data-test="pack-seguito">
          <div class="ht-elenco__testo">
            <h3 class="ht-elenco__titolo">{{ p.nome ?? p.packSlug }}</h3>
            <span class="ht-elenco__sotto">
              {{ t(`piattaforme.${p.piattaforma}`) }} ·
              {{ p.ultimaModifica ? t('regole.ultimaModifica', { data: formato.data(p.ultimaModifica) }) : t('seguiti.pack.nonLette') }}
            </span>
          </div>
          <div class="ht-elenco__azioni">
            <RouterLink :to="`/regole${ancoraPack(p)}`" class="ht-btn-testo">{{ t('seguiti.pack.vediRegole') }}</RouterLink>
            <button
              type="button"
              class="rc-btn rc-btn--icon ht-btn-distruttivo"
              data-test="rimuovi"
              :aria-label="`${t('seguiti.nonSeguire')}: ${p.nome ?? p.packSlug}`"
              :title="t('seguiti.nonSeguire')"
              :disabled="inCorso === `pack-${p.piattaforma}-${p.packSlug}`"
              @click="rimuoviPack(p)"
            >
              <Icona nome="elimina" />
            </button>
          </div>
        </li>
      </ul>
    </Card>
  </StatoRisorsa>
</template>
