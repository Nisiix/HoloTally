/** Traduce gli errori di PostgREST in errori dell'API, senza esporre il messaggio originale. */
import { ErroreApi } from './http.ts';

export interface ErrorePostgrest {
  message: string;
  code?: string;
  hint?: string | null;
}

export function erroreDaDb(e: ErrorePostgrest): Error {
  if (e.message === 'limite_wallet') {
    const massimo = e.hint && /^\d+$/.test(e.hint) ? e.hint : null;
    return new ErroreApi('limite_wallet', massimo ? `Hai raggiunto il numero massimo di wallet del tuo piano (${massimo}).` : 'Hai raggiunto il numero massimo di wallet del tuo piano.');
  }
  const errore = new Error(`Errore del database ${e.code ?? 'sconosciuto'}`);
  errore.name = 'ErroreDatabase';
  return errore;
}
