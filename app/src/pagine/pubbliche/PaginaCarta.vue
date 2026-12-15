<script setup lang="ts">
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import Card from '../../componenti/Card.vue';
import StatoRisorsa from '../../componenti/StatoRisorsa.vue';
import StatoVuoto from '../../componenti/StatoVuoto.vue';
import CostoAccantoPrezzo from '../../componenti/CostoAccantoPrezzo.vue';
import SeguiCarta from '../../componenti/SeguiCarta.vue';
import { useFormato } from '../../composables/useFormato.ts';
import { useRisorsa } from '../../composables/useRisorsa.ts';
import { leggiCarta, passaggiCarta } from '../../servizi/dati.ts';

const props = defineProps<{ id: string }>();
const { t } = useI18n();
const formato = useFormato();

const risorsa = useRisorsa(
  async () => {
    const id = Number(props.id);
    const [carta, passaggi] = await Promise.all([leggiCarta(id), passaggiCarta(id)]);
    return { carta, passaggi };
  },
  { vuoto: (d) => d.carta === null },
);

watch(() => props.id, () => void risorsa.ricarica());
watch(
  () => risorsa.dati.value?.carta,
  (carta) => {
    if (carta && typeof document !== 'undefined') document.title = `${carta.nome ?? t('carta.titoloSenzaNome')} – HoloTally`;
  },
);
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <StatoRisorsa :stato="risorsa.stato.value" :errore="risorsa.errore.value" :righe="6" @riprova="risorsa.ricarica">
      <template #vuoto>
        <StatoVuoto icona="cerca" :titolo="t('carta.nonTrovata.titolo')" :testo="t('carta.nonTrovata.testo')">
          <RouterLink to="/certificato" class="rc-btn rc-btn--secondary">{{ t('strumenti.certificato') }}</RouterLink>
        </StatoVuoto>
      </template>
      <template v-if="risorsa.dati.value?.carta">
        <div class="ht-testa-pagina">
          <h1 class="ht-titolo-pagina">{{ risorsa.dati.value.carta.nome ?? t('carta.titoloSenzaNome') }}</h1>
          <p class="ht-riga-azioni">
            <span class="rc-chip">{{ t(`piattaforme.${risorsa.dati.value.carta.piattaforma}`) }}</span>
            <span v-if="risorsa.dati.value.carta.chain" class="rc-chip">{{ t(`chain.${risorsa.dati.value.carta.chain}`) }}</span>
            <span v-if="risorsa.dati.value.carta.voto" class="rc-chip">{{ t('carta.voto', { voto: `${risorsa.dati.value.carta.grader ?? ''} ${risorsa.dati.value.carta.voto}`.trim() }) }}</span>
            <span v-if="risorsa.dati.value.carta.certificato" class="ht-nota">
              {{ t('carta.certificato', { grader: risorsa.dati.value.carta.grader ?? '', numero: risorsa.dati.value.carta.certificato }) }}
            </span>
          </p>
          <SeguiCarta :carta-id="risorsa.dati.value.carta.id" />
        </div>

        <Card aria-labelledby="titolo-costo">
          <h2 id="titolo-costo" class="ht-titolo-card ht-card-testa">{{ t('costoAtteso.titolo') }}</h2>
          <div class="ht-pila">
            <div class="rc-stat">
              <div class="rc-stat__label">{{ t('carta.valoreDichiarato') }}</div>
              <div class="ht-valore-usdc">
                {{ risorsa.dati.value.carta.valoreDichiaratoMicro !== null ? formato.usdc(risorsa.dati.value.carta.valoreDichiaratoMicro) : t('comuni.nonDisponibile') }}
              </div>
            </div>
            <CostoAccantoPrezzo :carta="risorsa.dati.value.carta" />
          </div>
        </Card>

        <Card aria-labelledby="titolo-storia">
          <h2 id="titolo-storia" class="ht-titolo-card ht-card-testa">{{ t('carta.storia') }}</h2>
          <p v-if="risorsa.dati.value.passaggi.length === 0" class="ht-testo">{{ t('carta.nessunPassaggio') }}</p>
          <div v-else class="ht-tabella-scorri">
            <table class="ht-tabella">
              <thead>
                <tr>
                  <th scope="col">{{ t('carta.colonne.data') }}</th>
                  <th scope="col">{{ t('carta.colonne.tipo') }}</th>
                  <th scope="col">{{ t('carta.colonne.da') }}</th>
                  <th scope="col">{{ t('carta.colonne.a') }}</th>
                  <th scope="col" class="ht-num">{{ t('carta.colonne.prezzo') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in risorsa.dati.value.passaggi" :key="p.id">
                  <td>{{ formato.data(p.data) }}</td>
                  <td>{{ t(`tipiMovimento.${p.tipo}`) }}</td>
                  <td class="ht-indirizzo">{{ p.da ? formato.indirizzo(p.da) : '—' }}</td>
                  <td class="ht-indirizzo">{{ p.a ? formato.indirizzo(p.a) : '—' }}</td>
                  <td class="ht-num">{{ p.prezzoMicro !== null ? formato.usdc(p.prezzoMicro) : '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="risorsa.dati.value.carta.proprietario" class="ht-nota">
            {{ t('carta.proprietario') }}: <span class="ht-indirizzo">{{ formato.indirizzo(risorsa.dati.value.carta.proprietario) }}</span>
          </p>
        </Card>
      </template>
    </StatoRisorsa>
  </div>
</template>
