/** Passaggi di proprietà di una carta ricavati dai movimenti (F2, storia dello slab). */
import type { Movimento, TipoMovimento } from '@holotally/core';
import type { Passaggio } from './tipi.ts';

const ENTRATE: ReadonlySet<TipoMovimento> = new Set(['acquisto_pack', 'acquisto_mercato', 'trasferimento_in']);

export function passaggioDaMovimento(m: Movimento): Passaggio | null {
  if (!m.cartaRif) return null;
  const controparte = m.controparte ?? null;
  const entrata = ENTRATE.has(m.tipo);
  return {
    chain: m.chain,
    tx: m.tx,
    indiceEvento: m.indiceEvento,
    data: m.data,
    da: entrata ? controparte : m.wallet,
    a: entrata ? m.wallet : controparte,
    tipo: m.tipo,
    piattaforma: m.piattaforma,
    prezzoMicro: m.stimato || m.importoMicro === 0 ? null : m.importoMicro,
  };
}
