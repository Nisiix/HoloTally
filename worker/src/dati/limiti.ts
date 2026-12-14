/**
 * Limiti di spesa dell'utente (policy `limiti_propri` della RLS: tutto filtrato per utente).
 * L'utente scrive solo periodo, piattaforma, importo, canale e attivo: mai ultimo_avviso,
 * che aggiornano gli avvisi (repository.ts). Le regole del piano sono trigger del database.
 */
import type { CanaleAvviso, PeriodoLimite, Piattaforma } from '@holotally/core';
import { conBooleani } from './comune.ts';
import { traduciErrore } from './errori.ts';
import type { RigaLimite } from './tipi.ts';

const COLONNE = 'id, periodo, piattaforma, importo_eur, canale, attivo, ultimo_avviso, creato';

export interface DatiLimite {
  periodo: PeriodoLimite;
  piattaforma: Piattaforma | null;
  importoEur: number;
  canale: CanaleAvviso;
  attivo: boolean;
}

function aLimite(r: Record<string, unknown>): RigaLimite {
  return conBooleani<RigaLimite>(r, ['attivo']);
}

export async function elencaLimiti(db: D1Database, utenteId: string): Promise<RigaLimite[]> {
  const { results } = await db.prepare(`select ${COLONNE} from limiti where utente = ?1 order by creato, rowid`).bind(utenteId).all();
  return results.map(aLimite);
}

/** Errori: limite_solo_pro, numero_limiti, input_non_valido. */
export async function creaLimite(db: D1Database, utenteId: string, d: DatiLimite): Promise<RigaLimite> {
  try {
    const riga = await db
      .prepare(
        `insert into limiti (utente, periodo, piattaforma, importo_eur, canale, attivo) values (?1, ?2, ?3, ?4, ?5, ?6)
         returning ${COLONNE}`,
      )
      .bind(utenteId, d.periodo, d.piattaforma, d.importoEur, d.canale, d.attivo ? 1 : 0)
      .first();
    if (!riga) throw new Error('Inserimento del limite senza riga restituita');
    return aLimite(riga);
  } catch (e) {
    throw traduciErrore(e);
  }
}

/** Falso se il limite non esiste o non è dell'utente. Errori: limite_solo_pro, input_non_valido. */
export async function aggiornaLimite(db: D1Database, utenteId: string, id: string, d: DatiLimite): Promise<boolean> {
  try {
    const r = await db
      .prepare(
        `update limiti set periodo = ?3, piattaforma = ?4, importo_eur = ?5, canale = ?6, attivo = ?7
         where id = ?2 and utente = ?1`,
      )
      .bind(utenteId, id, d.periodo, d.piattaforma, d.importoEur, d.canale, d.attivo ? 1 : 0)
      .run();
    return r.meta.changes > 0;
  } catch (e) {
    throw traduciErrore(e);
  }
}

export async function eliminaLimite(db: D1Database, utenteId: string, id: string): Promise<boolean> {
  const r = await db.prepare('delete from limiti where id = ?2 and utente = ?1').bind(utenteId, id).run();
  return r.meta.changes > 0;
}
