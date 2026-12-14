<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { microAUsdc, usdcAMicro } from '@holotally/core';
import Card from '../../componenti/Card.vue';
import CostoAccantoPrezzo from '../../componenti/CostoAccantoPrezzo.vue';
import RicercaCertificato from '../../componenti/RicercaCertificato.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import { useFormato } from '../../composables/useFormato.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { carteConCertificato } from '../../servizi/dati.ts';

const { t } = useI18n();
const formato = useFormato();
const certificato = ref('');
const risorsa = useRisorsa(() => carteConCertificato(certificato.value), { immediata: false, vuoto: (c) => c.length === 0 });

const differenzaMicro = computed(() => {
  const valori = (risorsa.dati.value ?? []).map((c) => c.valoreDichiaratoMicro).filter((v): v is number => v !== null);
  if (valori.length < 2) return null;
  return usdcAMicro(microAUsdc(Math.max(...valori)) - microAUsdc(Math.min(...valori)));
});
const piattaforme = computed(() => new Set((risorsa.dati.value ?? []).map((c) => c.piattaforma)).size);

function cerca(numero: string): void {
  certificato.value = numero;
  void risorsa.ricarica();
}
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('prezzi.titolo') }}</h1>
      <p class="ht-intro">{{ t('prezzi.intro') }}</p>
    </div>
    <RicercaCertificato @cerca="cerca" />
    <section v-if="certificato" aria-live="polite" class="ht-pila">
      <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" @riprova="risorsa.ricarica">
        <template #vuoto>
          <StatoVuoto icona="certificato" :titolo="t('certificato.vuoto.titolo')" :testo="t('certificato.vuoto.testo')" />
        </template>
        <div v-if="risorsa.dati.value" class="ht-pila">
          <p class="ht-avviso ht-avviso--neutro">
            {{ differenzaMicro !== null && piattaforme > 1 ? t('prezzi.differenza', { importo: formato.usdc(differenzaMicro) }) : t('prezzi.unaSola') }}
          </p>
          <Card v-for="c in risorsa.dati.value" :key="c.id" :aria-label="t(`piattaforme.${c.piattaforma}`)">
            <div class="ht-card-testa">
              <h2 class="ht-titolo-card">{{ t(`piattaforme.${c.piattaforma}`) }}</h2>
              <RouterLink :to="`/carta/${c.id}`" class="ht-btn-testo">{{ t('carta.apri') }}</RouterLink>
            </div>
            <div class="ht-pila">
              <p class="ht-testo">
                {{ t('prezzi.colonne.valore') }}:
                <strong>{{ c.valoreDichiaratoMicro !== null ? formato.usdc(c.valoreDichiaratoMicro) : t('comuni.nonDisponibile') }}</strong>
              </p>
              <CostoAccantoPrezzo :carta="c" />
            </div>
          </Card>
        </div>
      </StatoRisorsa>
    </section>
  </div>
</template>
