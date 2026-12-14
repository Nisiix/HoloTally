<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTesti } from '../composables/useTesti.ts';
import { useFormato } from '../composables/useFormato.ts';
import Icona from './Icona.vue';

const props = defineProps<{ chiave: 'privacy' | 'termini' }>();
const { t } = useI18n();
const testi = useTesti();
const formato = useFormato();
const sezioni = computed(() => testi<{ titolo: string; testo: string[] }[]>(`${props.chiave}.sezioni`));
const DATA_BOZZA = '2026-12-14T12:00:00Z';
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t(`${chiave}.titolo`) }}</h1>
      <p class="ht-nota">{{ t('legale.aggiornata', { data: formato.data(DATA_BOZZA) }) }}</p>
    </div>
    <p class="ht-avviso ht-bozza" role="note"><Icona nome="avviso" />{{ t('legale.bozza') }}</p>
    <div class="ht-documento__corpo">
      <section v-for="(s, i) in sezioni" :key="s.titolo" class="ht-documento__sezione" :aria-labelledby="`${chiave}-${i}`">
        <h2 :id="`${chiave}-${i}`" class="ht-titolo-sezione">{{ s.titolo }}</h2>
        <p v-for="p in s.testo" :key="p" class="ht-testo">{{ p }}</p>
      </section>
    </div>
  </div>
</template>
