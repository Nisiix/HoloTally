/**
 * Piano dell'utente, abbonamento e prova gratuita.
 * Sostituiscono le funzioni Postgres pro_attivo(), piano_utente() e avvia_prova().
 */
import { PREZZI_PRO, type Piano } from '@holotally/core';
import { conBooleani, PIANO_SQL, PRO_ATTIVO_SQL } from './comune.ts';
import { ErroreDati } from './errori.ts';
import type { RigaAbbonamento } from './tipi.ts';

export async function leggiProAttivo(db: D1Database): Promise<boolean> {
  const attivo = await db.prepare(`select ${PRO_ATTIVO_SQL} as attivo`).first<number>('attivo');
  return attivo === 1;
}

/** Piano effettivo dell'utente adesso, dalla vista piano_utenti. */
export async function leggiPiano(db: D1Database, utenteId: string): Promise<Piano> {
  const piano = await db.prepare(`select ${PIANO_SQL} as piano`).bind(utenteId).first<string>('piano');
  return piano === 'pro' ? 'pro' : 'free';
}

export async function leggiAbbonamento(db: D1Database, utenteId: string): Promise<RigaAbbonamento | null> {
  const riga = await db
    .prepare('select stato, intervallo, scadenza, prova_fino, prova_usata, aggiornato from abbonamenti where utente = ?1')
    .bind(utenteId)
    .first();
  return riga ? conBooleani<RigaAbbonamento>(riga, ['prova_usata']) : null;
}

/**
 * Avvia la prova Pro di 14 giorni e restituisce la fine. Una sola volta per utente, e solo
 * con il Pro attivo. Errori: non_autenticato, pro_non_attivo, prova_gia_usata.
 */
export async function avviaProva(db: D1Database, utenteId: string, ora: Date = new Date()): Promise<string> {
  if (!utenteId) throw new ErroreDati('non_autenticato');
  if (!(await leggiProAttivo(db))) throw new ErroreDati('pro_non_attivo');
  const fine = new Date(ora.getTime() + PREZZI_PRO.giorniProva * 86_400_000).toISOString();
  // L'aggiornamento avviene solo se la prova non è già stata usata: altrimenti nessuna riga restituita.
  const riga = await db
    .prepare(
      `insert into abbonamenti (utente, prova_fino, prova_usata, aggiornato) values (?1, ?2, 1, ?3)
       on conflict (utente) do update set prova_fino = excluded.prova_fino, prova_usata = 1, aggiornato = excluded.aggiornato
         where not abbonamenti.prova_usata
       returning prova_fino`,
    )
    .bind(utenteId, fine, ora.toISOString())
    .first<string>('prova_fino');
  if (riga === null) throw new ErroreDati('prova_gia_usata');
  return riga;
}

/** Funzioni riservate al Pro: `limite_solo_pro` (403) per gli altri piani. */
export async function richiediPro(db: D1Database, utenteId: string): Promise<void> {
  if ((await leggiPiano(db, utenteId)) !== 'pro') throw new ErroreDati('limite_solo_pro');
}
