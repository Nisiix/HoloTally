<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { TELEFONO_VERDE_ISS } from '../config.ts';
import SceltaLingua from './SceltaLingua.vue';
import Marchio from './Marchio.vue';
import Icona from './Icona.vue';

const { t } = useI18n();
const telefono = `tel:${TELEFONO_VERDE_ISS.replace(/\s/g, '')}`;
</script>

<template>
  <footer class="ht-piede">
    <div class="ht-contenitore ht-piede__griglia">
      <div class="ht-piede__marchio">
        <span class="ht-brand"><Marchio /> HoloTally</span>
        <p class="ht-piede__testo">{{ t('piede.indipendenza') }}</p>
        <SceltaLingua />
      </div>
      <nav :aria-label="t('piede.strumenti')">
        <h2 class="ht-piede__titolo">{{ t('piede.strumenti') }}</h2>
        <ul class="ht-piede__lista">
          <li><RouterLink to="/prova">{{ t('strumenti.prova') }}</RouterLink></li>
          <li><RouterLink to="/certificato">{{ t('strumenti.certificato') }}</RouterLink></li>
          <li><RouterLink to="/regole">{{ t('strumenti.regole') }}</RouterLink></li>
          <li><RouterLink to="/ritiro">{{ t('strumenti.ritiro') }}</RouterLink></li>
          <li><RouterLink to="/prezzi">{{ t('strumenti.prezzi') }}</RouterLink></li>
        </ul>
      </nav>
      <nav :aria-label="t('piede.informazioni')">
        <h2 class="ht-piede__titolo">{{ t('piede.informazioni') }}</h2>
        <ul class="ht-piede__lista">
          <li><RouterLink to="/guida">{{ t('nav.guida') }}</RouterLink></li>
          <li><RouterLink to="/piani">{{ t('nav.piani') }}</RouterLink></li>
          <li><RouterLink to="/privacy">{{ t('piede.privacy') }}</RouterLink></li>
          <li><RouterLink to="/termini">{{ t('piede.termini') }}</RouterLink></li>
        </ul>
      </nav>
    </div>
    <div class="ht-contenitore ht-piede__gioco">
      <p>
        {{ t('piede.gioco', { numero: TELEFONO_VERDE_ISS }) }}
        <a :href="telefono" class="ht-piede__telefono" data-test="telefono-iss">
          <Icona nome="telefono" :dimensione="18" />{{ t('piede.chiamaIss') }}
        </a>
      </p>
    </div>
  </footer>
</template>
