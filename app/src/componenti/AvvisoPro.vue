<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePiano } from '../composables/usePiano.ts';

/**
 * Avviso neutro al posto di un'azione inclusa nel Pro: dice cosa comprende e porta ai Piani.
 * Se il Pro non è ancora attivo (`pro_attivo` falso) lo dice, invece di offrire un'azione che non funziona.
 */
const props = defineProps<{ testo: string }>();
const { t } = useI18n();
const { proAttivo } = usePiano();
const messaggio = computed(() => (proAttivo.value ? props.testo : `${props.testo} ${t('comuni.proNonAttivo')}`));
</script>

<template>
  <div class="ht-avviso ht-avviso--neutro ht-avviso-pro" data-test="avviso-pro">
    <span class="rc-chip rc-chip--solid">{{ t('comuni.pro') }}</span>
    <div class="ht-avviso-pro__testo">
      <p>{{ messaggio }}</p>
      <RouterLink to="/piani" class="ht-btn-testo">{{ t('comuni.scopriPro') }}</RouterLink>
    </div>
  </div>
</template>
