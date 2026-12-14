<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import LimitBar from './LimitBar.vue';
import { chiaveNomeLimite, type LimiteValutato } from '../composables/limiti.ts';

const props = defineProps<{ valutato: LimiteValutato }>();
const { t } = useI18n();
const nome = computed(() => {
  const base = t(chiaveNomeLimite(props.valutato.limite));
  const p = props.valutato.limite.piattaforma;
  return p ? t('limite.conPiattaforma', { nome: base, piattaforma: t(`piattaforme.${p}`) }) : base;
});
</script>

<template>
  <LimitBar
    :nome="nome"
    :speso-eur="valutato.stato.spesoEur"
    :importo-eur="valutato.limite.importoEur"
    :attivo="valutato.limite.attivo"
  />
</template>
