/** Strumenti comuni del livello dati: istanti nel formato del database e conversione delle righe. */
import { REGOLE_PIANO } from '@holotally/core';
import { ErroreDati } from './errori.ts';

/** Piano dell'utente ?1 dalla vista piano_utenti ('free' se l'utente non esiste). */
export const PIANO_SQL = `coalesce((select p.piano from piano_utenti p where p.user_id = ?1), 'free')`;

/** Pro attivo: stessa espressione della vista piano_utenti. */
export const PRO_ATTIVO_SQL = `coalesce((select json_extract(i.valore, '$') from impostazioni i where i.chiave = 'pro_attivo'), 0) = 1`;

/**
 * Movimenti visibili all'utente ?1 (alias `m`): solo quelli dei suoi wallet; nel Free gli ultimi
 * 12 mesi (REGOLE_PIANO.free.storicoMesi). È la policy `movimenti_propri` della RLS di Postgres.
 */
export const MOVIMENTI_VISIBILI_SQL = `
  m.wallet in (select w.indirizzo from wallet_utente w where w.utente = ?1)
  and (
    m.data >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${Number(REGOLE_PIANO.free.storicoMesi)} months')
    or ${PIANO_SQL} = 'pro'
  )`;

/** Istante nel formato canonico del database (UTC, millisecondi, Z). Rifiuta i valori non validi. */
export function istante(valore: string | Date): string {
  const data = valore instanceof Date ? valore : new Date(valore);
  if (Number.isNaN(data.getTime())) throw new ErroreDati('input_non_valido');
  return data.toISOString();
}

export function istanteOpzionale(valore: string | Date | null | undefined): string | null {
  return valore === null || valore === undefined ? null : istante(valore);
}

/** Giorno AAAA-MM-GG (UTC) di un istante o di una data già in quel formato. */
export function giorno(valore: string | Date): string {
  if (typeof valore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valore)) return valore;
  return istante(valore).slice(0, 10);
}

export type Riga = Record<string, unknown>;

/** Converte in booleani le colonne 0/1 indicate (come le restituiva PostgREST). */
export function conBooleani<T>(riga: Riga, colonne: readonly string[]): T {
  const copia: Riga = { ...riga };
  for (const c of colonne) if (c in copia && copia[c] !== null) copia[c] = copia[c] === 1 || copia[c] === true;
  return copia as T;
}

/** Legge come JSON le colonne di testo indicate (jsonb in Postgres). */
export function conJson<T>(riga: Riga, colonne: readonly string[]): T {
  const copia: Riga = { ...riga };
  for (const c of colonne) if (typeof copia[c] === 'string') copia[c] = JSON.parse(copia[c] as string);
  return copia as T;
}

/** Valori di un filtro `in` passati come un solo parametro JSON (D1 accetta al massimo 100 parametri). */
export function elencoJson(valori: readonly string[]): string {
  return JSON.stringify([...new Set(valori)]);
}
