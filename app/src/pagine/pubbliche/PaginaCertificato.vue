<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import Card from '../../componenti/Card.vue';
import ElencoCarte from '../../componenti/ElencoCarte.vue';
import RicercaCertificato from '../../componenti/RicercaCertificato.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useFormato } from '../../composables/useFormato.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { cercaCertificato } from '../../servizi/api.ts';

const { t } = useI18n();
const formato = useFormato();
const numero = ref('');
const risorsa = useRisorsa(() => cercaCertificato(numero.value), {
  immediata: false,
  vuoto: (r) => r.carte.length === 0 && r.certificato === null,
});

function cerca(n: string): void {
  numero.value = n;
  void risorsa.ricarica();
}
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('certificato.titolo') }}</h1>
      <p class="ht-intro">{{ t('certificato.intro') }}</p>
    </div>
    <RicercaCertificato @cerca="cerca" />
    <section v-if="numero" aria-live="polite" class="ht-pila">
      <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
        <template #vuoto>
          <StatoVuoto icona="certificato" :titolo="t('certificato.vuoto.titolo')" :testo="t('certificato.vuoto.testo')" />
        </template>
        <div v-if="risorsa.dati.value" class="ht-griglia ht-griglia--2">
          <Card v-if="risorsa.dati.value.certificato" aria-labelledby="titolo-psa">
            <h2 id="titolo-psa" class="ht-titolo-card ht-card-testa">{{ t('certificato.psa.titolo') }}</h2>
            <dl class="ht-documento__voci">
              <div v-if="risorsa.dati.value.certificato.soggetto"><dt>{{ t('certificato.psa.soggetto') }}</dt><dd>{{ risorsa.dati.value.certificato.soggetto }}</dd></div>
              <div v-if="risorsa.dati.value.certificato.marca"><dt>{{ t('certificato.psa.marca') }}</dt><dd>{{ risorsa.dati.value.certificato.marca }}</dd></div>
              <div v-if="risorsa.dati.value.certificato.anno"><dt>{{ t('certificato.psa.anno') }}</dt><dd>{{ risorsa.dati.value.certificato.anno }}</dd></div>
              <div v-if="risorsa.dati.value.certificato.voto"><dt>{{ t('certificato.psa.voto') }}</dt><dd>{{ risorsa.dati.value.certificato.voto }}</dd></div>
              <div v-if="risorsa.dati.value.certificato.popolazione !== null">
                <dt>{{ t('certificato.psa.popolazione') }}</dt><dd>{{ formato.numero(risorsa.dati.value.certificato.popolazione, 0) }}</dd>
              </div>
            </dl>
          </Card>
          <Card aria-labelledby="titolo-risultati">
            <h2 id="titolo-risultati" class="ht-titolo-card ht-card-testa">{{ t('certificato.risultati') }}</h2>
            <ElencoCarte v-if="risorsa.dati.value.carte.length" :carte="risorsa.dati.value.carte" />
            <p v-else class="ht-testo">{{ t('certificato.nessunaPiattaforma') }}</p>
          </Card>
        </div>
      </StatoRisorsa>
    </section>
  </div>
</template>
