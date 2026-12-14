<script setup lang="ts">
import Icona from './Icona.vue';
import type { NomeIcona } from './icone.ts';

defineProps<{ icona: NomeIcona; titolo: string; testo: string; chip?: string }>();
</script>

<template>
  <article class="rc-feature">
    <div class="ht-feature__testa">
      <span class="rc-feature__icon"><Icona :nome="icona" :dimensione="22" /></span>
      <span v-if="chip" class="rc-chip rc-chip--solid">{{ chip }}</span>
    </div>
    <h3 class="rc-feature__title">{{ titolo }}</h3>
    <p class="rc-feature__text">{{ testo }}</p>
  </article>
</template>
