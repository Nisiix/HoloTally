<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useFormato } from '../composables/useFormato.ts';

// `attivo` vale true se non indicato (Vue altrimenti trasforma un booleano assente in false).
const props = withDefaults(defineProps<{ nome: string; spesoEur: number; importoEur: number; attivo?: boolean }>(), { attivo: true });
const { t } = useI18n();
const formato = useFormato();

const percentuale = computed(() =>
  props.importoEur > 0 ? Math.round((props.spesoEur / props.importoEur) * 100) : props.spesoEur > 0 ? 100 : 0,
);
const superato = computed(() => props.spesoEur >= props.importoEur && props.importoEur > 0);
const resto = computed(() => {
  if (!props.attivo) return t('limite.inPausa');
  return superato.value
    ? t('limite.superato', { importo: formato.value.euro(props.spesoEur - props.importoEur) })
    : t('limite.restano', { importo: formato.value.euro(props.importoEur - props.spesoEur) });
});
const descrizione = computed(() =>
  t('limite.spesoSu', { speso: formato.value.euro(props.spesoEur), totale: formato.value.euro(props.importoEur) }),
);
</script>

<template>
  <div class="rc-limit" :class="{ 'ht-limit--superato': superato }">
    <div class="rc-limit__head">
      <span class="rc-limit__name">{{ nome }}</span>
      <span class="rc-limit__rest">{{ resto }}</span>
    </div>
    <div
      class="rc-limit__track"
      role="progressbar"
      :aria-label="nome"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.min(percentuale, 100)"
      :aria-valuetext="`${descrizione}. ${resto}`"
    >
      <div class="rc-limit__fill" :style="{ width: `${Math.min(percentuale, 100)}%` }" />
    </div>
    <div class="ht-limit__dettaglio">{{ descrizione }}</div>
  </div>
</template>
