/**
 * Beezie su Solana: evento Anchor `BuybackExecuted` del `programma` claw = buyback.
 * Corpo dell'evento (Borsh, da verificare in Fase 0 sull'IDL o su transazioni reali):
 * utente (32 byte), nft (32), importo lordo (u64), netto (u64), commissione (u64).
 * Si registra il netto, cioè quanto arriva all'utente.
 */
import { base58 } from '@scure/base';
import type { TransazioneSolana } from '../rpc/tipi-solana.ts';
import type { ContestoDecodifica, DecodificatoreSolana, MovimentoDecodificato } from './tipi.ts';
import { dataTransazione, eRiuscita, eventiAnchor } from './solana-comune.ts';
import { creaMovimento, microUsdc } from './movimento.ts';

const P = 'beezie' as const;
export const EVENTO_BUYBACK = 'BuybackExecuted';
const LUNGHEZZA_MINIMA = 32 + 32 + 8 * 3;

export interface BuybackBeezie {
  utente: string;
  nft: string;
  lordo: bigint;
  netto: bigint;
  commissione: bigint;
}

export function leggiBuybackExecuted(corpo: Uint8Array): BuybackBeezie | null {
  if (corpo.length < LUNGHEZZA_MINIMA) return null;
  const vista = new DataView(corpo.buffer, corpo.byteOffset, corpo.byteLength);
  return {
    utente: base58.encode(corpo.slice(0, 32)),
    nft: base58.encode(corpo.slice(32, 64)),
    lordo: vista.getBigUint64(64, true),
    netto: vista.getBigUint64(72, true),
    commissione: vista.getBigUint64(80, true),
  };
}

export const beezieSolana: DecodificatoreSolana = {
  piattaforma: P,
  chain: 'solana',

  decodifica(tx: TransazioneSolana, ctx: ContestoDecodifica): MovimentoDecodificato[] {
    if (!eRiuscita(tx)) return [];
    const data = dataTransazione(tx);
    const programmi = ctx.registro.indirizzi({ piattaforma: P, chain: 'solana', ruolo: 'programma', data });
    const movimenti: MovimentoDecodificato[] = [];
    for (const evento of eventiAnchor(tx, programmi, EVENTO_BUYBACK)) {
      const b = leggiBuybackExecuted(evento.corpo);
      if (!b) {
        ctx.opzioni?.segnala?.('evento_non_leggibile');
        continue;
      }
      if (b.utente !== ctx.wallet) continue;
      const importo = microUsdc(b.netto);
      if (importo === null) {
        ctx.opzioni?.segnala?.('importo_non_valido');
        continue;
      }
      movimenti.push(creaMovimento({
        chain: 'solana', tx: tx.transaction.signatures[0]!, indiceEvento: evento.indice, data, wallet: ctx.wallet,
        piattaforma: P, tipo: 'buyback', importoMicro: importo, cartaRif: b.nft, controparte: evento.programma,
      }));
    }
    return movimenti;
  },
};
