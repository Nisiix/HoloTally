<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import SezionePrezzi from '../../componenti/SezionePrezzi.vue';
import Card from '../../componenti/Card.vue';
import Icona from '../../componenti/Icona.vue';
import { useTesti } from '../../composables/useTesti.ts';

const { t } = useI18n();
const testi = useTesti();
const righe = computed(() => testi<{ funzione: string; free: string; pro: string }[]>('piani.confronto.righe'));
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('piani.titolo') }}</h1>
      <p class="ht-intro">{{ t('piani.intro') }}</p>
    </div>
    <SezionePrezzi />
    <p class="ht-avviso ht-avviso--neutro"><Icona nome="info" />{{ t('piani.stato') }}</p>
    <Card aria-labelledby="titolo-confronto">
      <h2 id="titolo-confronto" class="ht-titolo-sezione ht-card-testa">{{ t('piani.confronto.titolo') }}</h2>
      <div class="ht-tabella-scorri">
        <table class="ht-tabella">
          <thead>
            <tr>
              <th scope="col">{{ t('piani.confronto.funzione') }}</th>
              <th scope="col">{{ t('piani.free.nome') }}</th>
              <th scope="col">{{ t('piani.pro.nome') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in righe" :key="r.funzione">
              <th scope="row">{{ r.funzione }}</th>
              <td>{{ r.free }}</td>
              <td>{{ r.pro }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  </div>
</template>
