/**
 * POST account-elimina → { ok: true }
 * Cancellazione completa dell'account (GDPR): annulla l'eventuale abbonamento Stripe, poi elimina l'utente;
 * le tabelle degli utenti hanno ON DELETE CASCADE. Se l'annullamento fallisce l'account resta, per non lasciare
 * un abbonamento che continua ad addebitare.
 */
import type { RepoAbbonamenti } from '../_shared/abbonamenti.ts';
import { utenteRichiesto, type VerificaToken } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import type { Log } from '../_shared/log.ts';
import { ErroreStripe, type ClientStripe } from '../_shared/stripe.ts';

const STATI_CHIUSI: readonly string[] = ['canceled', 'incomplete_expired'];

export interface DipendenzeAccountElimina {
  cors: ConfigCors;
  log: Log;
  autentica: VerificaToken;
  repo: RepoAbbonamenti;
  stripe: ClientStripe | null;
  /** Eliminazione dell'utente dal database (sul Worker: D1, a cascata). */
  eliminaUtente: (id: string) => Promise<void>;
}

export function creaGestoreAccountElimina(d: DipendenzeAccountElimina) {
  async function annullaAbbonamento(id: string): Promise<void> {
    if (!d.stripe) throw new ErroreApi('servizio_non_configurato');
    try {
      await d.stripe.richiesta('DELETE', `/v1/subscriptions/${encodeURIComponent(id)}`);
    } catch (e) {
      if (!(e instanceof ErroreStripe && e.stato === 404)) throw e;
    }
  }

  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const utente = await utenteRichiesto(req, d.autentica);
    const abbonamento = await d.repo.leggi(utente.id);
    if (abbonamento?.stripeSubscription && !STATI_CHIUSI.includes(abbonamento.stato ?? '')) {
      await annullaAbbonamento(abbonamento.stripeSubscription);
    }
    await d.eliminaUtente(utente.id);
    d.log.info('account_eliminato');
    return { ok: true };
  });
}
