/**
 * Carte e pack seguiti (policy `carte_seguite_proprie` e `pack_seguiti_propri`): l'utente vede e
 * toglie i propri in ogni piano, ma ne aggiunge di nuovi solo nel Pro (errore `limite_solo_pro`).
 */
import type { Piattaforma } from '@holotally/core';
import { ErroreDati, traduciErrore } from './errori.ts';
import { leggiPiano } from './piano.ts';
import type { RigaPackSeguito } from './tipi.ts';

async function richiediPro(db: D1Database, utenteId: string): Promise<void> {
  if ((await leggiPiano(db, utenteId)) !== 'pro') throw new ErroreDati('limite_solo_pro');
}

export async function elencaCarteSeguite(db: D1Database, utenteId: string): Promise<number[]> {
  const { results } = await db
    .prepare('select carta_id from carte_seguite where utente = ?1 order by creato, rowid')
    .bind(utenteId)
    .all<{ carta_id: number }>();
  return results.map((r) => r.carta_id);
}

export async function seguiCarta(db: D1Database, utenteId: string, cartaId: number): Promise<void> {
  await richiediPro(db, utenteId);
  try {
    await db.prepare('insert into carte_seguite (utente, carta_id) values (?1, ?2) on conflict do nothing').bind(utenteId, cartaId).run();
  } catch (e) {
    throw traduciErrore(e);
  }
}

export async function smettiDiSeguireCarta(db: D1Database, utenteId: string, cartaId: number): Promise<boolean> {
  const r = await db.prepare('delete from carte_seguite where utente = ?1 and carta_id = ?2').bind(utenteId, cartaId).run();
  return r.meta.changes > 0;
}

export async function elencaPackSeguiti(db: D1Database, utenteId: string): Promise<RigaPackSeguito[]> {
  const { results } = await db
    .prepare('select piattaforma, pack_slug, creato from pack_seguiti where utente = ?1 order by creato, rowid')
    .bind(utenteId)
    .all<RigaPackSeguito>();
  return results;
}

export async function seguiPack(db: D1Database, utenteId: string, piattaforma: Piattaforma, packSlug: string): Promise<void> {
  await richiediPro(db, utenteId);
  try {
    await db
      .prepare('insert into pack_seguiti (utente, piattaforma, pack_slug) values (?1, ?2, ?3) on conflict do nothing')
      .bind(utenteId, piattaforma, packSlug)
      .run();
  } catch (e) {
    throw traduciErrore(e);
  }
}

export async function smettiDiSeguirePack(db: D1Database, utenteId: string, piattaforma: Piattaforma, packSlug: string): Promise<boolean> {
  const r = await db
    .prepare('delete from pack_seguiti where utente = ?1 and piattaforma = ?2 and pack_slug = ?3')
    .bind(utenteId, piattaforma, packSlug)
    .run();
  return r.meta.changes > 0;
}
