/** Movimenti e carte dell'utente: solo quelli dei wallet collegati (policy `movimenti_propri` della RLS). */
import { conBooleani, conJson, istanteOpzionale, MOVIMENTI_VISIBILI_SQL } from './comune.ts';
import type { RigaCarta, RigaMovimento } from './tipi.ts';

export interface PeriodoMovimenti {
  /** Incluso. */
  dal?: string | null;
  /** Escluso. */
  al?: string | null;
}

/** Movimenti dei wallet dell'utente in ordine di data; nel Free solo gli ultimi 12 mesi. */
export async function leggiMovimenti(db: D1Database, utenteId: string, periodo: PeriodoMovimenti = {}): Promise<RigaMovimento[]> {
  const { results } = await db
    .prepare(
      `select m.* from movimenti m
       where ${MOVIMENTI_VISIBILI_SQL}
         and (?2 is null or m.data >= ?2)
         and (?3 is null or m.data < ?3)
       order by m.data, m.id`,
    )
    .bind(utenteId, istanteOpzionale(periodo.dal), istanteOpzionale(periodo.al))
    .all();
  return results.map((r) => conBooleani<RigaMovimento>(r, ['stimato']));
}

/** Carte il cui proprietario attuale è uno dei wallet dell'utente (i dati delle carte sono pubblici). */
export async function carteDellUtente(db: D1Database, utenteId: string): Promise<RigaCarta[]> {
  const { results } = await db
    .prepare(
      `select c.* from carte c
       where c.proprietario in (select w.indirizzo from wallet_utente w where w.utente = ?1)
       order by c.nome is null, c.nome, c.id`,
    )
    .bind(utenteId)
    .all();
  return results.map((r) => conJson<RigaCarta>(r, ['metadati']));
}
