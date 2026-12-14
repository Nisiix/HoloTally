<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import CampoTesto from './CampoTesto.vue';

const emit = defineEmits<{ cerca: [certificato: string] }>();
const { t } = useI18n();
const testo = ref('');
const errore = ref<string | null>(null);

function invia(): void {
  const pulito = testo.value.replace(/\s/g, '');
  if (!/^\d{5,12}$/.test(pulito)) {
    errore.value = t('certificato.aiuto');
    return;
  }
  errore.value = null;
  emit('cerca', pulito);
}
</script>

<template>
  <form class="ht-modulo" role="search" novalidate @submit.prevent="invia">
    <CampoTesto v-model="testo" :etichetta="t('certificato.campo')" inputmode="numeric" :aiuto="t('certificato.aiuto')" :errore="errore" />
    <div><button type="submit" class="rc-btn rc-btn--primary">{{ t('certificato.azione') }}</button></div>
  </form>
</template>
