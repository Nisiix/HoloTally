<script setup lang="ts">
import Icona from './Icona.vue';
import type { NomeIcona } from './icone.ts';

withDefaults(defineProps<{ titolo: string; testo?: string; icona?: NomeIcona }>(), { icona: 'info', testo: '' });
</script>

<template>
  <div class="ht-stato">
    <span class="rc-feature__icon"><Icona :nome="icona" :dimensione="22" /></span>
    <h2 class="ht-stato__titolo">{{ titolo }}</h2>
    <p v-if="testo" class="ht-stato__testo">{{ testo }}</p>
    <div v-if="$slots.default" class="ht-stato__azioni"><slot /></div>
  </div>
</template>
