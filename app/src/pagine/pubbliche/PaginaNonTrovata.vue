<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import StatoVuoto from '../../componenti/StatoVuoto.vue';

const { t } = useI18n();
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <h1 class="ht-titolo-pagina">{{ t('nonTrovata.titolo') }}</h1>
    <StatoVuoto icona="cerca" :titolo="t('nonTrovata.testo')">
      <RouterLink to="/" class="rc-btn rc-btn--primary">{{ t('nonTrovata.azione') }}</RouterLink>
      <RouterLink to="/guida" class="rc-btn rc-btn--secondary">{{ t('nav.guida') }}</RouterLink>
    </StatoVuoto>
  </div>
</template>
