<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useFormato } from '../composables/useFormato.ts';
import type { Carta } from '../servizi/modelli.ts';
import Icona from './Icona.vue';

defineProps<{ carte: readonly Carta[]; conValori?: boolean }>();
const { t } = useI18n();
const formato = useFormato();
</script>

<template>
  <ul class="ht-elenco">
    <li v-for="c in carte" :key="c.id">
      <div class="ht-elenco__testo">
        <RouterLink :to="`/carta/${c.id}`" class="ht-elenco__titolo">{{ c.nome ?? t('carta.titoloSenzaNome') }}</RouterLink>
        <span class="ht-elenco__sotto">
          {{ t(`piattaforme.${c.piattaforma}`) }}<template v-if="c.chain"> · {{ t(`chain.${c.chain}`) }}</template>
          <template v-if="c.grader && c.voto"> · {{ c.grader }} {{ c.voto }}</template>
          <template v-if="c.certificato"> · {{ t('carta.certificato', { grader: c.grader ?? '', numero: c.certificato }) }}</template>
        </span>
      </div>
      <div v-if="conValori" class="ht-elenco__testo ht-a-destra">
        <span class="ht-importo">
          {{ c.valoreDichiaratoMicro !== null ? formato.usdc(c.valoreDichiaratoMicro) : t('comuni.nonDisponibile') }}
        </span>
        <span class="ht-elenco__sotto">
          {{ t('comuni.valoreDichiarato') }}<template v-if="c.ultimaVenditaMicro !== null">
            · {{ t('riepilogo.ultimaVendita', { importo: formato.usdc(c.ultimaVenditaMicro) }) }}</template>
        </span>
      </div>
      <RouterLink v-else :to="`/carta/${c.id}`" class="rc-btn rc-btn--icon" :aria-label="t('carta.apri')" :title="t('carta.apri')">
        <Icona nome="freccia" />
      </RouterLink>
    </li>
  </ul>
</template>
