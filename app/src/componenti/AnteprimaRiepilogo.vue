<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { calcolaRiepilogo, usdcAMicro, type Movimento } from '@holotally/core';
import Card from './Card.vue';
import StatTile from './StatTile.vue';
import LimitBar from './LimitBar.vue';

const { t } = useI18n();

// Numeri d'esempio, calcolati con le stesse funzioni del riepilogo reale (cambio fisso 1:1).
function esempio(tipo: Movimento['tipo'], usdc: number, giorno: number): Movimento {
  return {
    chain: 'solana', tx: `esempio-${tipo}-${giorno}`, indiceEvento: 0, data: `2026-12-${String(giorno).padStart(2, '0')}T12:00:00Z`,
    wallet: 'esempio', piattaforma: 'collector_crypt', tipo, importoMicro: usdcAMicro(usdc), token: 'USDC', stimato: false,
  };
}
const movimenti = [esempio('acquisto_pack', 220, 3), esempio('acquisto_pack', 200, 9), esempio('buyback', 186.5, 10)];
const riepilogo = calcolaRiepilogo(movimenti, new Map([['2026-12-01', 1]]), 190);
const limiteEsempio = 300;
const spesoMese = 220;
</script>

<template>
  <Card variante="raised" tag="figure" class="ht-anteprima" :aria-label="t('landing.hero.anteprimaEtichetta')">
    <div class="ht-anteprima__testa">
      <span class="ht-titolo-card">{{ t('landing.hero.anteprimaMese') }}</span>
      <span class="rc-chip">{{ t('comuni.esempio') }}</span>
    </div>
    <div class="ht-griglia-stat">
      <StatTile :etichetta="t('riepilogo.speso')" :valore="riepilogo.spesoEur" />
      <StatTile :etichetta="t('riepilogo.rientrato')" :valore="riepilogo.rientratoEur" />
      <StatTile :etichetta="t('riepilogo.valoreCarte')" :qualifica="t('comuni.valoreDichiarato')" :valore="riepilogo.valoreCarteEur" />
      <StatTile :etichetta="t('riepilogo.netto')" :valore="riepilogo.nettoEur" segno />
    </div>
    <LimitBar :nome="t('limite.nomeMese')" :speso-eur="spesoMese" :importo-eur="limiteEsempio" />
  </Card>
</template>
