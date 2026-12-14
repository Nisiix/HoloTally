<script setup lang="ts">
import { useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { LINGUE, type Lingua } from '../i18n/index.ts';
import { useLingua } from '../composables/useLingua.ts';

const { t } = useI18n();
const { lingua } = useLingua();
const id = useId();
</script>

<template>
  <div class="ht-lingua">
    <label :for="id" class="ht-lingua__etichetta">{{ t('lingua.etichetta') }}</label>
    <select :id="id" class="ht-select" :value="lingua" @change="lingua = ($event.target as HTMLSelectElement).value as Lingua">
      <option v-for="l in LINGUE" :key="l" :value="l" :lang="l">{{ t(`lingua.${l}`) }}</option>
    </select>
  </div>
</template>
