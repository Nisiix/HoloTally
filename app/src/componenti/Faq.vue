<script setup lang="ts">
defineProps<{ voci: readonly { domanda: string; risposta: string }[] }>();
</script>

<template>
  <div class="ht-faq">
    <details v-for="v in voci" :key="v.domanda">
      <summary>{{ v.domanda }}</summary>
      <p>{{ v.risposta }}</p>
    </details>
  </div>
</template>
