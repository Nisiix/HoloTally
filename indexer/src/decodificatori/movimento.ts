/** Costruzione dei movimenti e conversione degli importi, comuni ai decodificatori. */
import type { Chain, Piattaforma, TipoMovimento } from '@holotally/core';
import { TOKEN_USDC, type Condizione, type MovimentoDecodificato } from './tipi.ts';

export interface DatiMovimento {
  chain: Chain;
  tx: string;
  indiceEvento: number;
  data: string;
  wallet: string;
  piattaforma: Piattaforma;
  tipo: TipoMovimento;
  importoMicro: number;
  stimato?: boolean;
  cartaRif?: string | null;
  controparte?: string | null;
  condizione?: Condizione;
}

export function creaMovimento(d: DatiMovimento): MovimentoDecodificato {
  const m: MovimentoDecodificato = {
    chain: d.chain,
    tx: d.tx,
    indiceEvento: d.indiceEvento,
    data: d.data,
    wallet: d.wallet,
    piattaforma: d.piattaforma,
    tipo: d.tipo,
    importoMicro: d.importoMicro,
    token: TOKEN_USDC,
    stimato: d.stimato ?? false,
    cartaRif: d.cartaRif ?? null,
    controparte: d.controparte ?? null,
  };
  if (d.condizione) m.condizione = d.condizione;
  return m;
}

const DECIMALI_USDC = 6;

/**
 * Importo in micro-USDC da un valore grezzo del token (USDC ha 6 decimali su tutte le chain usate).
 * null se i decimali non tornano o il valore supera gli interi sicuri.
 */
export function microUsdc(importo: bigint, decimali = DECIMALI_USDC): number | null {
  if (decimali !== DECIMALI_USDC || importo < 0n || importo > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(importo);
}
