<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import AnteprimaRiepilogo from '../../componenti/AnteprimaRiepilogo.vue';
import FeatureCard from '../../componenti/FeatureCard.vue';
import SezionePrezzi from '../../componenti/SezionePrezzi.vue';
import Faq from '../../componenti/Faq.vue';
import Icona from '../../componenti/Icona.vue';
import { useTesti } from '../../composables/useTesti.ts';
import type { NomeIcona } from '../../componenti/icone.ts';

const { t } = useI18n();
const testi = useTesti();

const funzioni: { chiave: string; icona: NomeIcona; pro?: boolean }[] = [
  { chiave: 'f1', icona: 'riepilogo' },
  { chiave: 'f5', icona: 'carte' },
  { chiave: 'f2', icona: 'storia' },
  { chiave: 'f6', icona: 'prezzi' },
  { chiave: 'f7', icona: 'costo' },
  { chiave: 'f8', icona: 'report', pro: true },
];
const passi = computed(() => testi<{ titolo: string; testo: string }[]>('landing.come.passi'));
const puntiSicurezza = computed(() => testi<string[]>('landing.sicurezza.punti'));
const faq = computed(() => testi<{ domanda: string; risposta: string }[]>('landing.faq.voci'));
</script>

<template>
  <div class="ht-contenitore">
    <section class="ht-hero" aria-labelledby="titolo-landing">
      <div class="ht-hero__testo">
        <h1 id="titolo-landing" class="ht-display">{{ t('landing.hero.titolo') }}</h1>
        <p class="ht-intro">{{ t('landing.hero.testo') }}</p>
        <div class="ht-riga-azioni">
          <RouterLink to="/accedi" class="rc-btn rc-btn--primary rc-btn--lg">{{ t('landing.hero.accedi') }}</RouterLink>
          <RouterLink to="/prova" class="rc-btn rc-btn--secondary rc-btn--lg">{{ t('landing.hero.prova') }}</RouterLink>
        </div>
        <p class="ht-hero__nota"><Icona nome="scudo" :dimensione="18" />{{ t('landing.hero.nota') }}</p>
      </div>
      <AnteprimaRiepilogo />
    </section>

    <section class="ht-sezione" aria-labelledby="titolo-funzioni">
      <div class="ht-sezione__testa">
        <h2 id="titolo-funzioni" class="ht-titolo-pagina">{{ t('landing.funzioni.titolo') }}</h2>
      </div>
      <div class="ht-griglia ht-griglia--3">
        <FeatureCard
          v-for="f in funzioni"
          :key="f.chiave"
          :icona="f.icona"
          :titolo="t(`landing.funzioni.${f.chiave}.titolo`)"
          :testo="t(`landing.funzioni.${f.chiave}.testo`)"
          :chip="f.pro ? t('comuni.pro') : undefined"
        />
      </div>
    </section>

    <section class="ht-sezione" aria-labelledby="titolo-come">
      <div class="ht-sezione__testa">
        <h2 id="titolo-come" class="ht-titolo-pagina">{{ t('landing.come.titolo') }}</h2>
      </div>
      <ol class="ht-passi">
        <li v-for="p in passi" :key="p.titolo" class="ht-passo">
          <h3 class="ht-titolo-card">{{ p.titolo }}</h3>
          <p class="ht-testo">{{ p.testo }}</p>
        </li>
      </ol>
    </section>

    <section class="ht-sezione ht-sicurezza" aria-labelledby="titolo-sicurezza">
      <div class="ht-sezione__testa">
        <h2 id="titolo-sicurezza" class="ht-titolo-pagina">{{ t('landing.sicurezza.titolo') }}</h2>
        <p class="ht-intro">{{ t('landing.sicurezza.testo') }}</p>
      </div>
      <ul class="ht-spunte">
        <li v-for="p in puntiSicurezza" :key="p"><Icona nome="scudo" />{{ p }}</li>
      </ul>
    </section>

    <section class="ht-sezione" aria-labelledby="titolo-prezzi">
      <div class="ht-sezione__testa">
        <h2 id="titolo-prezzi" class="ht-titolo-pagina">{{ t('landing.prezzi.titolo') }}</h2>
        <p class="ht-testo">{{ t('piani.intro') }}</p>
      </div>
      <SezionePrezzi />
    </section>

    <section class="ht-sezione" aria-labelledby="titolo-faq">
      <div class="ht-sezione__testa">
        <h2 id="titolo-faq" class="ht-titolo-pagina">{{ t('landing.faq.titolo') }}</h2>
      </div>
      <Faq :voci="faq" />
    </section>
  </div>
</template>
