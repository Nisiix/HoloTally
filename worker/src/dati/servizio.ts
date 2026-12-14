/**
 * Funzioni solo lato server: limitazione delle richieste e pulizia dei nonce.
 * Sostituiscono consuma_richiesta() e pulisci_nonce() di Postgres.
 */
import type { ContatoreRichieste } from '../../../supabase/functions/_shared/limite-richieste.ts';

const GIORNO_MS = 86_400_000;

/**
 * Conta una richiesta nella finestra fissa corrente della chiave (un hash, mai un IP in chiaro)
 * e dice se rientra nel massimo. Nello stesso batch elimina le finestre più vecchie di un giorno:
 * come in Postgres, le finestre devono durare al massimo un giorno.
 */
export async function consumaRichiesta(
  db: D1Database,
  chiave: string,
  massimo: number,
  finestraSecondi: number,
  ora: Date = new Date(),
): Promise<boolean> {
  if (!(finestraSecondi >= 1 && finestraSecondi * 1000 <= GIORNO_MS)) throw new RangeError('Finestra tra 1 secondo e un giorno');
  const durata = Math.trunc(finestraSecondi) * 1000;
  const inizio = new Date(Math.floor(ora.getTime() / durata) * durata).toISOString();
  const [conteggio] = await db.batch<{ conteggio: number }>([
    db
      .prepare(
        `insert into limiti_richieste (chiave, finestra, conteggio) values (?1, ?2, 1)
         on conflict (chiave, finestra) do update set conteggio = limiti_richieste.conteggio + 1
         returning conteggio`,
      )
      .bind(chiave, inizio),
    db.prepare('delete from limiti_richieste where finestra < ?1').bind(new Date(ora.getTime() - GIORNO_MS).toISOString()),
  ]);
  const totale = conteggio?.results[0]?.conteggio ?? Number.POSITIVE_INFINITY;
  return totale <= massimo;
}

/** Il contatore usato da limitaAnonimo e limitaUtente dei gestori. */
export function contatoreRichieste(db: D1Database): ContatoreRichieste {
  return { consuma: (chiave, massimo, finestraSecondi) => consumaRichiesta(db, chiave, massimo, finestraSecondi) };
}

/** Elimina i nonce scaduti da più di un giorno e restituisce quanti. */
export async function pulisciNonce(db: D1Database, ora: Date = new Date()): Promise<number> {
  const r = await db.prepare('delete from nonce_firma where scade < ?1').bind(new Date(ora.getTime() - GIORNO_MS).toISOString()).run();
  return r.meta.changes;
}
