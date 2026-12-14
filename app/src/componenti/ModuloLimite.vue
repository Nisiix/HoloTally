<script setup lang="ts">
import { reactive, ref, useId, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { CANALI_AVVISO, PERIODI_LIMITE, PIATTAFORME, type Limite, type RegolePiano } from '@holotally/core';
import CampoTesto from './CampoTesto.vue';
import { leggiImporto } from '../composables/validazione.ts';
import type { DatiLimite } from '../servizi/dati.ts';

const props = defineProps<{ limite: Limite | null; regole: RegolePiano; inCorso?: boolean }>();
const emit = defineEmits<{ salva: [dati: DatiLimite]; annulla: [] }>();
const { t } = useI18n();
const id = useId();

const modulo = reactive({ importo: '', periodo: 'mese' as DatiLimite['periodo'], piattaforma: '', canale: 'email' as DatiLimite['canale'] });
const errore = ref<string | null>(null);

watch(
  () => props.limite,
  (l) => {
    modulo.importo = l ? String(l.importoEur).replace('.', ',') : '';
    modulo.periodo = l?.periodo ?? 'mese';
    modulo.piattaforma = l?.piattaforma ?? '';
    modulo.canale = l?.canale ?? 'email';
  },
  { immediate: true },
);

function invia(): void {
  const importo = leggiImporto(modulo.importo);
  if (importo === null) {
    errore.value = t('validazione.importoNonValido');
    return;
  }
  errore.value = null;
  emit('salva', {
    importoEur: importo,
    periodo: modulo.periodo,
    piattaforma: props.regole.limitiPerPiattaforma && modulo.piattaforma ? (modulo.piattaforma as DatiLimite['piattaforma']) : null,
    canale: modulo.canale,
    attivo: props.limite?.attivo ?? true,
  });
}
</script>

<template>
  <form class="ht-modulo" novalidate @submit.prevent="invia">
    <CampoTesto v-model="modulo.importo" :etichetta="t('limiti.importo')" inputmode="decimal" :errore="errore" />
    <fieldset class="ht-gruppo">
      <legend>{{ t('limiti.periodo') }}</legend>
      <div class="ht-opzioni">
        <label v-for="p in PERIODI_LIMITE" :key="p" class="ht-opzione">
          <input v-model="modulo.periodo" type="radio" :name="`${id}-periodo`" :value="p" :disabled="!regole.periodiLimite.includes(p)" />
          <span>{{ t(`periodi.${p}`) }}</span>
        </label>
      </div>
    </fieldset>
    <div class="ht-campo">
      <label class="ht-campo__etichetta" :for="`${id}-piattaforma`">{{ t('limiti.piattaforma') }}</label>
      <select :id="`${id}-piattaforma`" v-model="modulo.piattaforma" class="ht-select" :disabled="!regole.limitiPerPiattaforma">
        <option value="">{{ t('limiti.tutte') }}</option>
        <option v-for="p in PIATTAFORME" :key="p" :value="p">{{ t(`piattaforme.${p}`) }}</option>
      </select>
    </div>
    <fieldset class="ht-gruppo">
      <legend>{{ t('limiti.canale') }}</legend>
      <div class="ht-opzioni">
        <label v-for="c in CANALI_AVVISO" :key="c" class="ht-opzione">
          <input v-model="modulo.canale" type="radio" :name="`${id}-canale`" :value="c" />
          <span>{{ t(`canali.${c}`) }}</span>
        </label>
      </div>
      <p v-if="modulo.canale === 'push'" class="ht-campo__aiuto">
        {{ t('limiti.pushNota') }} <RouterLink to="/app/impostazioni">{{ t('nav.impostazioni') }}</RouterLink>
      </p>
    </fieldset>
    <div class="ht-riga-azioni">
      <button type="submit" class="rc-btn rc-btn--primary" :disabled="inCorso">{{ t('comuni.salva') }}</button>
      <button v-if="limite" type="button" class="ht-btn-testo" @click="emit('annulla')">{{ t('comuni.annulla') }}</button>
    </div>
  </form>
</template>
