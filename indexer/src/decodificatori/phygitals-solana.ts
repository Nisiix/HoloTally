/**
 * Phygitals su Solana.
 * - Acquisto pack: USDC dal wallet a un indirizzo `raccolta`.
 * - Buyback: USDC da un indirizzo `buyback` al wallet, con la stessa condizione di Collector Crypt
 *   (il wallet deve avere acquisti di pack: regola generale di docs/FUNZIONAMENTO.md).
 * - Esclusi i pagamenti che coinvolgono indirizzi `interno` o `commissioni`.
 */
import type { TransazioneSolana } from '../rpc/tipi-solana.ts';
import type { ContestoDecodifica, DecodificatoreSolana, MovimentoDecodificato } from './tipi.ts';
import { dataTransazione, eRiuscita, trasferimentiToken } from './solana-comune.ts';
import { creaMovimento, microUsdc } from './movimento.ts';

const P = 'phygitals' as const;
const RUOLI_ESCLUSI = new Set(['interno', 'commissioni']);

export const phygitalsSolana: DecodificatoreSolana = {
  piattaforma: P,
  chain: 'solana',

  decodifica(tx: TransazioneSolana, ctx: ContestoDecodifica): MovimentoDecodificato[] {
    if (!eRiuscita(tx)) return [];
    const { wallet, registro } = ctx;
    const data = dataTransazione(tx);
    const ruoli = (x: string) => registro.ruoliDi(x, 'solana', data).filter((v) => v.piattaforma === P).map((v) => v.ruolo);
    if (ruoli(wallet).length > 0) return [];
    const token = registro.indirizzi({ piattaforma: P, chain: 'solana', ruolo: 'token_pagamento', data });
    const base = { chain: 'solana' as const, tx: tx.transaction.signatures[0]!, data, wallet, piattaforma: P };
    const movimenti: MovimentoDecodificato[] = [];

    for (const t of trasferimentiToken(tx)) {
      if (!token.includes(t.mint)) continue;
      const uscita = t.da === wallet;
      const controparte = uscita ? t.a : t.a === wallet ? t.da : null;
      if (controparte === null) continue;
      const suoi = ruoli(controparte);
      if (suoi.some((r) => RUOLI_ESCLUSI.has(r))) continue;
      const acquisto = uscita && suoi.includes('raccolta');
      const buyback = !uscita && suoi.includes('buyback');
      if (!acquisto && !buyback) continue;
      const importo = microUsdc(t.importo, t.decimali);
      if (importo === null) {
        ctx.opzioni?.segnala?.('importo_non_valido');
        continue;
      }
      movimenti.push(creaMovimento({
        ...base, indiceEvento: t.indice, tipo: acquisto ? 'acquisto_pack' : 'buyback', importoMicro: importo, controparte,
        ...(buyback ? { condizione: 'richiede_acquisti_pack' as const } : {}),
      }));
    }
    return movimenti;
  },
};
