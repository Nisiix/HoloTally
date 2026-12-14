<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useSessione } from '../composables/useSessione.ts';
import Marchio from './Marchio.vue';
import Icona from './Icona.vue';
import PulsanteTema from './PulsanteTema.vue';
import PiePagina from './PiePagina.vue';

const { t } = useI18n();
const { autenticato } = useSessione();
</script>

<template>
  <div class="rc-root ht-guscio">
    <a class="ht-salta" href="#contenuto">{{ t('nav.saltaAlContenuto') }}</a>
    <header class="ht-testata">
      <div class="ht-contenitore ht-testata__riga">
        <RouterLink to="/" class="ht-brand" :aria-label="t('nav.home')"><Marchio /><span>HoloTally</span></RouterLink>
        <nav class="ht-testata__nav" :aria-label="t('nav.principale')">
          <RouterLink to="/guida" class="ht-link-nav" data-test="link-guida">
            <Icona nome="guida" /><span>{{ t('nav.guida') }}</span>
          </RouterLink>
          <RouterLink to="/piani" class="ht-link-nav ht-solo-largo">{{ t('nav.piani') }}</RouterLink>
          <PulsanteTema />
          <RouterLink v-if="autenticato" to="/app" class="rc-btn rc-btn--secondary">{{ t('nav.mioRiepilogo') }}</RouterLink>
          <RouterLink v-else to="/accedi" class="rc-btn rc-btn--secondary">{{ t('nav.accedi') }}</RouterLink>
        </nav>
      </div>
    </header>
    <main id="contenuto" class="ht-principale" tabindex="-1">
      <RouterView />
    </main>
    <PiePagina />
  </div>
</template>
