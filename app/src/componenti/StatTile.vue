<script setup lang="ts">
import { computed } from 'vue';
import Importo from './Importo.vue';

const props = defineProps<{
  etichetta: string;
  valore: number;
  /** Risultato netto: segno scritto e colore del contenitore. */
  segno?: boolean;
  /** Etichetta breve accanto al nome, ad esempio "stimato" o "valore dichiarato". */
  qualifica?: string;
}>();

const variante = computed(() => {
  if (!props.segno || Math.abs(props.valore) < 0.005) return '';
  return props.valore < 0 ? 'rc-stat--negative' : 'rc-stat--positive';
});
</script>

<template>
  <div class="rc-stat" :class="variante">
    <div class="rc-stat__label">
      {{ etichetta }}<span v-if="qualifica" class="ht-qualifica"> · {{ qualifica }}</span>
    </div>
    <div class="rc-stat__value"><Importo :valore="valore" :segno="segno" /></div>
    <div v-if="$slots.default" class="ht-stat__nota"><slot /></div>
  </div>
</template>
