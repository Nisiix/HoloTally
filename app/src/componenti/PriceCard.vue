<script setup lang="ts">
import Icona from './Icona.vue';

defineProps<{
  nome: string;
  prezzo: string;
  periodo: string;
  alternativa?: string;
  nota?: string;
  punti: readonly string[];
  evidenza?: boolean;
}>();
</script>

<template>
  <article class="rc-price" :class="{ 'rc-price--featured': evidenza }">
    <div>
      <h3 class="rc-price__name">{{ nome }}</h3>
      <div class="rc-price__amount">{{ prezzo }} <span class="rc-price__period">{{ periodo }}</span></div>
      <p v-if="alternativa" class="rc-price__alt">{{ alternativa }}</p>
      <p v-if="nota" class="rc-price__alt">{{ nota }}</p>
    </div>
    <ul class="rc-price__list">
      <li v-for="punto in punti" :key="punto"><Icona nome="spunta" :dimensione="20" />{{ punto }}</li>
    </ul>
    <div class="ht-price__azione"><slot /></div>
  </article>
</template>
