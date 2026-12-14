/** Preferenze e iscrizioni alle notifiche push dell'utente (policy `preferenze_proprie` e `push_proprie`). */
import type { Lingua } from '@holotally/core';
import { conBooleani } from './comune.ts';
import { ErroreDati, traduciErrore } from './errori.ts';
import type { RigaPreferenze } from './tipi.ts';

export interface DatiPreferenze {
  lingua: Lingua;
  consensoEmail: boolean;
  consensoPush: boolean;
}

/** Null se l'utente non le ha mai salvate (l'app usa allora i valori predefiniti). */
export async function leggiPreferenze(db: D1Database, utenteId: string): Promise<RigaPreferenze | null> {
  const riga = await db
    .prepare('select lingua, consenso_email, consenso_push, aggiornato from preferenze where utente = ?1')
    .bind(utenteId)
    .first();
  return riga ? conBooleani<RigaPreferenze>(riga, ['consenso_email', 'consenso_push']) : null;
}

export async function salvaPreferenze(db: D1Database, utenteId: string, p: DatiPreferenze, ora: Date = new Date()): Promise<void> {
  try {
    await db
      .prepare(
        `insert into preferenze (utente, lingua, consenso_email, consenso_push, aggiornato) values (?1, ?2, ?3, ?4, ?5)
         on conflict (utente) do update set lingua = excluded.lingua, consenso_email = excluded.consenso_email,
           consenso_push = excluded.consenso_push, aggiornato = excluded.aggiornato`,
      )
      .bind(utenteId, p.lingua, p.consensoEmail ? 1 : 0, p.consensoPush ? 1 : 0, ora.toISOString())
      .run();
  } catch (e) {
    throw traduciErrore(e);
  }
}

export interface DatiIscrizionePush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Salva o aggiorna l'iscrizione con lo stesso endpoint. Un endpoint già registrato da un altro
 * utente non si tocca: come la violazione RLS di oggi (42501), l'errore è `non_autenticato`.
 */
export async function salvaIscrizionePush(db: D1Database, utenteId: string, d: DatiIscrizionePush): Promise<void> {
  let id: string | null;
  try {
    id = await db
      .prepare(
        `insert into iscrizioni_push (utente, endpoint, p256dh, auth) values (?1, ?2, ?3, ?4)
         on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth
           where iscrizioni_push.utente = excluded.utente
         returning id`,
      )
      .bind(utenteId, d.endpoint, d.p256dh, d.auth)
      .first<string>('id');
  } catch (e) {
    throw traduciErrore(e);
  }
  if (id === null) throw new ErroreDati('non_autenticato');
}

export async function rimuoviIscrizionePush(db: D1Database, utenteId: string, endpoint: string): Promise<boolean> {
  const r = await db.prepare('delete from iscrizioni_push where endpoint = ?2 and utente = ?1').bind(utenteId, endpoint).run();
  return r.meta.changes > 0;
}
