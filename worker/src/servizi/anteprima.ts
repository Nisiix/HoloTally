/**
 * Anteprima senza accesso entro i limiti del piano Workers gratuito: 10 ms di CPU e 50 richieste
 * esterne per invocazione. Si leggono solo le transazioni più recenti (Solana: le ultime
 * LIMITE_TRANSAZIONI firme di ogni conto; EVM: gli ultimi GIORNI_EVM giorni di blocchi), quindi
 * l'anteprima è sempre parziale e la risposta lo dice.
 */
import { leggiAnteprima } from '../../../indexer/src/anteprima.ts';
import type { LeggiAnteprima } from '../../../supabase/functions/anteprima/gestore.ts';

/** Firme lette per conto Solana: wallet + conto USDC = al massimo ~43 richieste RPC. */
export const LIMITE_TRANSAZIONI = 20;
/** Finestra EVM in giorni: poche chiamate eth_getLogs su Polygon e Base. */
export const GIORNI_EVM = 3;

export const leggiAnteprimaLimitata: LeggiAnteprima = (indirizzo, o) =>
  leggiAnteprima(indirizzo, { ...o, limiteFirme: LIMITE_TRANSAZIONI, giorniEvm: GIORNI_EVM });

export interface RispostaAnteprima {
  movimenti: { tx: string }[];
  parziale: boolean;
  chainLette: string[];
}

/** Aggiunge alla risposta del gestore il flag di lettura parziale e i conteggi per la pagina. */
export function segnaParziale(r: RispostaAnteprima): RispostaAnteprima & { limiteTransazioni: number; transazioni: number } {
  return {
    ...r,
    parziale: true,
    limiteTransazioni: LIMITE_TRANSAZIONI,
    transazioni: new Set(r.movimenti.map((m) => m.tx)).size,
  };
}
