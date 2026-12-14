<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { PREZZI_PRO, risparmioAnnuale } from '@holotally/core';
import PriceCard from './PriceCard.vue';
import { useFormato } from '../composables/useFormato.ts';
import { useTesti } from '../composables/useTesti.ts';

const { t } = useI18n();
const testi = useTesti();
const formato = useFormato();
const puntiFree = computed(() => testi<string[]>('piani.free.punti'));
const puntiPro = computed(() => testi<string[]>('piani.pro.punti'));
</script>

<template>
  <div class="ht-prezzi">
    <PriceCard
      :nome="t('piani.free.nome')"
      :prezzo="t('piani.free.prezzo')"
      :periodo="t('piani.free.periodo')"
      :punti="puntiFree"
    >
      <RouterLink to="/accedi" class="rc-btn rc-btn--secondary">{{ t('piani.free.azione') }}</RouterLink>
    </PriceCard>
    <PriceCard
      evidenza
      :nome="t('piani.pro.nome')"
      :prezzo="formato.euro(PREZZI_PRO.annualeEur)"
      :periodo="t('piani.pro.periodo')"
      :alternativa="t('piani.pro.alternativa', { mensile: formato.euro(PREZZI_PRO.mensileEur), percentuale: risparmioAnnuale() })"
      :nota="t('piani.pro.prova', { giorni: PREZZI_PRO.giorniProva })"
      :punti="puntiPro"
    >
      <RouterLink to="/app/impostazioni#piano" class="rc-btn rc-btn--secondary">{{ t('piani.pro.azione') }}</RouterLink>
    </PriceCard>
  </div>
</template>
