<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import Marchio from './Marchio.vue';
import Icona from './Icona.vue';
import PulsanteTema from './PulsanteTema.vue';
import PiePagina from './PiePagina.vue';
import type { NomeIcona } from './icone.ts';

const { t } = useI18n();
const voci: { to: string; chiave: string; icona: NomeIcona }[] = [
  { to: '/app', chiave: 'nav.riepilogo', icona: 'riepilogo' },
  { to: '/app/wallet', chiave: 'nav.wallet', icona: 'wallet' },
  { to: '/app/limiti', chiave: 'nav.limiti', icona: 'limite' },
  { to: '/app/carte', chiave: 'nav.carte', icona: 'carte' },
  { to: '/app/seguiti', chiave: 'nav.seguiti', icona: 'seguiti' },
  { to: '/app/report', chiave: 'nav.report', icona: 'report' },
  { to: '/app/impostazioni', chiave: 'nav.impostazioni', icona: 'impostazioni' },
];
</script>

<template>
  <div class="rc-root ht-guscio">
    <a class="ht-salta" href="#contenuto">{{ t('nav.saltaAlContenuto') }}</a>
    <header class="ht-testata">
      <div class="ht-contenitore ht-testata__riga">
        <RouterLink to="/app" class="ht-brand" :aria-label="t('nav.riepilogo')"><Marchio /><span>HoloTally</span></RouterLink>
        <div class="ht-testata__nav">
          <RouterLink
            to="/guida"
            class="rc-btn rc-btn--icon"
            data-test="link-guida"
            :aria-label="t('nav.apriGuida')"
            :title="t('nav.apriGuida')"
          >
            <Icona nome="guida" />
          </RouterLink>
          <PulsanteTema />
        </div>
      </div>
      <nav class="ht-contenitore ht-schede" :aria-label="t('nav.areaPersonale')">
        <RouterLink
          v-for="v in voci"
          :key="v.to"
          :to="v.to"
          class="ht-scheda"
          :exact-active-class="'ht-scheda--attiva'"
        >
          <Icona :nome="v.icona" :dimensione="18" /><span>{{ t(v.chiave) }}</span>
        </RouterLink>
        <RouterLink to="/guida" class="ht-scheda"><Icona nome="guida" :dimensione="18" /><span>{{ t('nav.guida') }}</span></RouterLink>
      </nav>
    </header>
    <main id="contenuto" class="ht-principale ht-contenitore ht-pagina-app" tabindex="-1">
      <RouterView />
    </main>
    <PiePagina />
  </div>
</template>
