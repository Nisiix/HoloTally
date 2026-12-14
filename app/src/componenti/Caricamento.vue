<script setup lang="ts">
import { useI18n } from 'vue-i18n';

withDefaults(defineProps<{ righe?: number }>(), { righe: 3 });
const { t } = useI18n();
</script>

<template>
  <div class="ht-caricamento" role="status" aria-live="polite">
    <span class="ht-sr">{{ t('stati.caricamento') }}</span>
    <div v-for="n in righe" :key="n" class="ht-scheletro" :style="{ width: `${100 - (n % 3) * 18}%` }" aria-hidden="true" />
  </div>
</template>
