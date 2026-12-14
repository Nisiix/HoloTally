<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTema } from '../composables/useTema.ts';
import Icona from './Icona.vue';

const { t } = useI18n();
const { scuro, alterna } = useTema();
const etichetta = computed(() => (scuro.value ? t('tema.passaAChiaro') : t('tema.passaAScuro')));
</script>

<template>
  <button
    type="button"
    class="rc-btn rc-btn--icon"
    data-test="pulsante-tema"
    :aria-label="etichetta"
    :title="etichetta"
    @click="alterna"
  >
    <Icona :nome="scuro ? 'sole' : 'luna'" />
  </button>
</template>
