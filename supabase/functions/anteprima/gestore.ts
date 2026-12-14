/**
 * POST anteprima { indirizzo } → { movimenti, parziale, chainLette }   (senza accesso)
 * Legge i movimenti di un indirizzo incollato senza salvarlo. Al massimo 5 richieste all'ora per IP.
 * La lettura on-chain è `leggiAnteprima` dell'indicizzatore, iniettata dal Worker (worker/src/servizi/anteprima.ts).
 */
import {
  famigliaIndirizzo,
  normalizzaIndirizzo,
  type Chain,
  type IndirizzoPiattaforma,
  type Movimento,
} from '@holotally/core';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import { limitaAnonimo, type ContatoreRichieste } from '../_shared/limite-richieste.ts';
import type { Log } from '../_shared/log.ts';
import { leggiCorpoJson, testoObbligatorio } from '../_shared/validazione.ts';

export const MAX_ANTEPRIME_ORA = 5;

export interface RpcAnteprima {
  solana?: string;
  polygon?: string;
  base?: string;
}

export type LeggiAnteprima = (
  indirizzo: string,
  opzioni: { rpc: RpcAnteprima; registro: IndirizzoPiattaforma[]; fetch?: typeof fetch; limiteFirme?: number; ora?: Date },
) => Promise<{ movimenti: Movimento[]; parziale: boolean; chainLette: Chain[] }>;

export interface DipendenzeAnteprima {
  cors: ConfigCors;
  log: Log;
  contatore: ContatoreRichieste;
  sale: string | undefined;
  rpc: RpcAnteprima;
  fetch: typeof fetch;
  leggiRegistro: () => Promise<IndirizzoPiattaforma[]>;
  leggiAnteprima: LeggiAnteprima;
  ora?: () => Date;
}

export function creaGestoreAnteprima(d: DipendenzeAnteprima) {
  const ora = d.ora ?? (() => new Date());
  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const corpo = await leggiCorpoJson(req, 2_000);
    const grezzo = testoObbligatorio(corpo, 'indirizzo', { max: 64 });
    const famiglia = famigliaIndirizzo(grezzo);
    if (!famiglia) throw new ErroreApi('input_non_valido', 'Indirizzo non valido.');
    const configurato = famiglia === 'solana' ? Boolean(d.rpc.solana) : Boolean(d.rpc.polygon || d.rpc.base);
    if (!configurato) throw new ErroreApi('servizio_non_configurato');
    await limitaAnonimo(req, { contatore: d.contatore, sale: d.sale, prefisso: 'anteprima', massimo: MAX_ANTEPRIME_ORA, finestraSecondi: 3600 });

    const registro = await d.leggiRegistro();
    const risultato = await d.leggiAnteprima(normalizzaIndirizzo(grezzo), { rpc: d.rpc, registro, fetch: d.fetch, ora: ora() });
    d.log.info('anteprima_letta', { famiglia, movimenti: risultato.movimenti.length, parziale: risultato.parziale });
    return { movimenti: risultato.movimenti, parziale: risultato.parziale, chainLette: risultato.chainLette };
  });
}
