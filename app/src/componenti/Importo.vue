<script setup lang="ts">
import { computed } from 'vue';
import { useFormato } from '../composables/useFormato.ts';

const props = defineProps<{ valore: number; segno?: boolean }>();
const formato = useFormato();
const testo = computed(() => (props.segno ? formato.value.euroConSegno(props.valore) : formato.value.euro(props.valore)));
</script>

<template>
  <span class="ht-importo">{{ testo }}</span>
</template>
