/**
 * Wallet dell'utente. Al posto della RLS: ogni query filtra per `utente = utenteId`; l'utente
 * aggiunge solo wallet in sola lettura (i verificati passano dalla firma, repository.ts) e modifica
 * solo l'etichetta. Il limite del piano e la coda dell'indicizzatore sono trigger del database.
 */
import { REGOLE_PIANO, type FamigliaIndirizzo } from '@holotally/core';
import { ErroreDati, traduciErrore } from './errori.ts';
import { leggiPiano } from './piano.ts';
import type { RigaWallet } from './tipi.ts';

const COLONNE = 'id, famiglia, indirizzo, etichetta, stato, creato';

/** Forma canonica salvata (era il trigger prepara_wallet): senza spazi, EVM in minuscolo. */
export function indirizzoCanonico(famiglia: FamigliaIndirizzo, indirizzo: string): string {
  const pulito = indirizzo.trim();
  return famiglia === 'evm' ? pulito.toLowerCase() : pulito;
}

/** Errore di scrittura di un wallet: `limite_wallet` con il massimo del piano, duplicato come `wallet_duplicato`. */
export async function erroreWallet(db: D1Database, utenteId: string, e: unknown): Promise<unknown> {
  const errore = traduciErrore(e, { duplicato: 'wallet_duplicato' });
  if (errore instanceof ErroreDati && errore.codice === 'limite_wallet') {
    const massimo = REGOLE_PIANO[await leggiPiano(db, utenteId)].maxWallet;
    return new ErroreDati('limite_wallet', { massimo, causa: e });
  }
  return errore;
}

export async function elencaWallet(db: D1Database, utenteId: string): Promise<RigaWallet[]> {
  const { results } = await db
    .prepare(`select ${COLONNE} from wallet_utente where utente = ?1 order by creato, rowid`)
    .bind(utenteId)
    .all<RigaWallet>();
  return results;
}

export async function aggiungiWalletSolaLettura(
  db: D1Database,
  utenteId: string,
  famiglia: FamigliaIndirizzo,
  indirizzo: string,
  etichetta: string | null,
): Promise<RigaWallet> {
  try {
    const riga = await db
      .prepare(
        `insert into wallet_utente (utente, famiglia, indirizzo, etichetta, stato) values (?1, ?2, ?3, ?4, 'sola_lettura')
         returning ${COLONNE}`,
      )
      .bind(utenteId, famiglia, indirizzoCanonico(famiglia, indirizzo), etichetta)
      .first<RigaWallet>();
    if (!riga) throw new Error('Inserimento del wallet senza riga restituita');
    return riga;
  } catch (e) {
    throw await erroreWallet(db, utenteId, e);
  }
}

/** Cambia solo l'etichetta. Falso se il wallet non esiste o non è dell'utente. */
export async function rinominaWallet(db: D1Database, utenteId: string, id: string, etichetta: string | null): Promise<boolean> {
  try {
    const r = await db.prepare('update wallet_utente set etichetta = ?3 where id = ?2 and utente = ?1').bind(utenteId, id, etichetta).run();
    return r.meta.changes > 0;
  } catch (e) {
    throw traduciErrore(e);
  }
}

/** Falso se il wallet non esiste o non è dell'utente. */
export async function rimuoviWallet(db: D1Database, utenteId: string, id: string): Promise<boolean> {
  const r = await db.prepare('delete from wallet_utente where id = ?2 and utente = ?1').bind(utenteId, id).run();
  return r.meta.changes > 0;
}
