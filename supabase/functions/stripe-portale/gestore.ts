/** POST stripe-portale → { url } del portale clienti Stripe (disdetta, cambio piano, fatture). */
import { sessionePortale, type RepoAbbonamenti } from '../_shared/abbonamenti.ts';
import { utenteRichiesto, type VerificaToken } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import type { Log } from '../_shared/log.ts';
import type { ClientStripe } from '../_shared/stripe.ts';

export interface DipendenzeStripePortale {
  cors: ConfigCors;
  log: Log;
  autentica: VerificaToken;
  repo: RepoAbbonamenti;
  stripe: ClientStripe | null;
  appUrl: string | undefined;
}

export function creaGestoreStripePortale(d: DipendenzeStripePortale) {
  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const utente = await utenteRichiesto(req, d.autentica);
    if (!d.stripe) throw new ErroreApi('servizio_non_configurato');
    const abbonamento = await d.repo.leggi(utente.id);
    if (!abbonamento?.stripeCustomer) throw new ErroreApi('non_trovato', 'Nessun abbonamento collegato a questo account.');
    return { url: await sessionePortale(d.stripe, abbonamento.stripeCustomer, d.appUrl) };
  });
}
