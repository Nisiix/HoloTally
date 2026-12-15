/**
 * Account di test del manutentore e interruttore "Pro di prova" (tabella `account_test`, migrazione 0005).
 * Un account diventa di test solo con un inserimento diretto nel database (docs/CONFIGURAZIONE.md):
 * qui non esiste alcuna funzione che crei la riga. L'utente può solo leggere e cambiare il proprio
 * `pro_forzato`, che la vista `piano_utenti` usa per renderlo Pro indipendentemente da `pro_attivo`.
 */
import { ErroreDati } from './errori.ts';

export interface AccountTest {
  proForzato: boolean;
}

/** Stato dell'account di test dell'utente; null se l'utente non è un account di test. */
export async function leggiAccountTest(db: D1Database, utenteId: string): Promise<AccountTest | null> {
  const forzato = await db.prepare('select pro_forzato from account_test where utente = ?1').bind(utenteId).first<number>('pro_forzato');
  return forzato === null ? null : { proForzato: forzato === 1 };
}

/**
 * Accende o spegne il Pro forzato dell'utente. Aggiorna solo la sua riga, che deve già esistere:
 * per un utente che non è un account di test `non_trovato` (404) e nessuna riga creata.
 */
export async function impostaProForzato(db: D1Database, utenteId: string, valore: boolean, ora: Date = new Date()): Promise<AccountTest> {
  if (!utenteId) throw new ErroreDati('non_autenticato');
  const forzato = await db
    .prepare('update account_test set pro_forzato = ?2, aggiornato = ?3 where utente = ?1 returning pro_forzato')
    .bind(utenteId, valore ? 1 : 0, ora.toISOString())
    .first<number>('pro_forzato');
  if (forzato === null) throw new ErroreDati('non_trovato');
  return { proForzato: forzato === 1 };
}
