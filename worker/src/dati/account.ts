/** Esportazione (art. 20 GDPR) e cancellazione dei dati dell'account. Sostituisce esporta_dati() di Postgres. */
import { conBooleani, MOVIMENTI_VISIBILI_SQL } from './comune.ts';
import type { RigaAbbonamento, RigaLimite, RigaMovimento, RigaPackSeguito, RigaPreferenze, RigaWallet } from './tipi.ts';

/** Carta salvata per il calcolatore del ritiro, come esportata. */
export interface CartaRitiroEsportata {
  id: string;
  carta_id: number | null;
  etichetta: string | null;
  valore_eur: number;
  creato: string;
}

export interface DatiEsportati {
  esportato_il: string;
  wallet: RigaWallet[];
  limiti: RigaLimite[];
  preferenze: RigaPreferenze | null;
  /** Senza gli id Stripe. */
  abbonamento: RigaAbbonamento | null;
  /** Solo la data: endpoint e chiavi restano riservati. */
  iscrizioni_push: { creato: string }[];
  carte_seguite: number[];
  pack_seguiti: RigaPackSeguito[];
  carte_ritiro: CartaRitiroEsportata[];
  /** Solo per gli account di test del manutentore (tabella account_test); null per tutti gli altri. */
  account_test: { pro_forzato: boolean; aggiornato: string } | null;
  /** Gli stessi movimenti che l'utente vede nell'app (nel Free gli ultimi 12 mesi). */
  movimenti: RigaMovimento[];
}

/** Tutti i dati dell'utente, letti in un'unica richiesta a D1 (batch). */
export async function esportaDati(db: D1Database, utenteId: string, ora: Date = new Date()): Promise<DatiEsportati> {
  const leggi = (sql: string) => db.prepare(sql).bind(utenteId);
  const [wallet, limiti, preferenze, abbonamento, push, carte, pack, ritiro, test, movimenti] = await db.batch<Record<string, unknown>>([
    leggi('select id, famiglia, indirizzo, etichetta, stato, creato from wallet_utente where utente = ?1 order by creato, rowid'),
    leggi(`select id, periodo, piattaforma, importo_eur, canale, attivo, ultimo_avviso, creato
           from limiti where utente = ?1 order by creato, rowid`),
    leggi('select lingua, consenso_email, consenso_push, aggiornato from preferenze where utente = ?1'),
    leggi('select stato, intervallo, scadenza, prova_fino, prova_usata, aggiornato from abbonamenti where utente = ?1'),
    leggi('select creato from iscrizioni_push where utente = ?1 order by creato, rowid'),
    leggi('select carta_id from carte_seguite where utente = ?1 order by creato, rowid'),
    leggi('select piattaforma, pack_slug, creato from pack_seguiti where utente = ?1 order by creato, rowid'),
    leggi('select id, carta_id, etichetta, valore_eur, creato from carte_ritiro where utente = ?1 order by creato, rowid'),
    leggi('select pro_forzato, aggiornato from account_test where utente = ?1'),
    leggi(`select m.* from movimenti m where ${MOVIMENTI_VISIBILI_SQL} order by m.data, m.id`),
  ]);
  const righe = (r: D1Result<Record<string, unknown>> | undefined) => r?.results ?? [];
  const prima = righe(preferenze)[0];
  const abb = righe(abbonamento)[0];
  const rigaTest = righe(test)[0];
  return {
    esportato_il: ora.toISOString(),
    wallet: righe(wallet) as unknown as RigaWallet[],
    limiti: righe(limiti).map((r) => conBooleani<RigaLimite>(r, ['attivo'])),
    preferenze: prima ? conBooleani<RigaPreferenze>(prima, ['consenso_email', 'consenso_push']) : null,
    abbonamento: abb ? conBooleani<RigaAbbonamento>(abb, ['prova_usata']) : null,
    iscrizioni_push: righe(push) as { creato: string }[],
    carte_seguite: righe(carte).map((r) => Number(r.carta_id)),
    pack_seguiti: righe(pack) as unknown as RigaPackSeguito[],
    carte_ritiro: righe(ritiro) as unknown as CartaRitiroEsportata[],
    account_test: rigaTest ? conBooleani<{ pro_forzato: boolean; aggiornato: string }>(rigaTest, ['pro_forzato']) : null,
    movimenti: righe(movimenti).map((r) => conBooleani<RigaMovimento>(r, ['stimato'])),
  };
}

/**
 * Elimina l'utente di Better Auth: le chiavi esterne con ON DELETE CASCADE eliminano sessioni,
 * account collegati e tutti i dati dell'utente. Falso se l'utente non esiste.
 * L'annullamento dell'abbonamento Stripe va fatto prima (gestore account-elimina).
 */
export async function eliminaAccount(db: D1Database, utenteId: string): Promise<boolean> {
  const r = await db.prepare('delete from "user" where id = ?1').bind(utenteId).run();
  return r.meta.changes > 0;
}
