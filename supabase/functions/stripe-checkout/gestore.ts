/**
 * POST stripe-checkout { intervallo: 'mese' | 'anno' } → { url }
 * Apre una sessione Stripe Checkout per il Pro. Prova di 14 giorni solo se non è già stata usata.
 * Se c'è già un abbonamento in corso restituisce l'URL del portale clienti, per evitare doppi addebiti.
 */
import { PREZZI_PRO } from '@holotally/core';
import {
  PERCORSO_ABBONAMENTO,
  STATI_IN_CORSO,
  sessionePortale,
  type RepoAbbonamenti,
} from '../_shared/abbonamenti.ts';
import { urlApp } from '../_shared/url-app.ts';
import { utenteRichiesto, type VerificaToken } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import type { Log } from '../_shared/log.ts';
import type { ClientStripe } from '../_shared/stripe.ts';
import { leggiCorpoJson, sceltaObbligatoria } from '../_shared/validazione.ts';

export interface DipendenzeStripeCheckout {
  cors: ConfigCors;
  log: Log;
  autentica: VerificaToken;
  proAttivo: () => Promise<boolean>;
  repo: RepoAbbonamenti;
  /** null se STRIPE_SECRET_KEY manca. */
  stripe: ClientStripe | null;
  prezzi: { mese?: string; anno?: string };
  appUrl: string | undefined;
}

export function creaGestoreStripeCheckout(d: DipendenzeStripeCheckout) {
  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    const utente = await utenteRichiesto(req, d.autentica);
    const intervallo = sceltaObbligatoria(await leggiCorpoJson(req), 'intervallo', ['mese', 'anno'] as const);
    if (!(await d.proAttivo())) throw new ErroreApi('pro_non_attivo', 'Il piano Pro non è ancora disponibile.');
    const prezzo = d.prezzi[intervallo];
    if (!d.stripe || !prezzo) throw new ErroreApi('servizio_non_configurato');
    const stripe = d.stripe;
    const ritornoOk = urlApp(d.appUrl, `${PERCORSO_ABBONAMENTO}?checkout=completato`);
    const ritornoAnnullato = urlApp(d.appUrl, `${PERCORSO_ABBONAMENTO}?checkout=annullato`);

    const abbonamento = await d.repo.leggi(utente.id);
    if (abbonamento?.stripeCustomer && abbonamento.stripeSubscription && STATI_IN_CORSO.includes(abbonamento.stato ?? '')) {
      return { url: await sessionePortale(stripe, abbonamento.stripeCustomer, d.appUrl) };
    }

    let cliente = abbonamento?.stripeCustomer ?? null;
    if (!cliente) {
      // La chiave di idempotenza evita due clienti se l'utente apre due checkout insieme.
      const nuovo = await stripe.richiesta<{ id: string }>(
        'POST',
        '/v1/customers',
        { email: utente.email ?? undefined, metadata: { utente: utente.id } },
        { idempotenza: `cliente-${utente.id}` },
      );
      cliente = nuovo.id;
      await d.repo.salvaCliente(utente.id, cliente);
    }

    const sessione = await stripe.richiesta<{ url: string }>('POST', '/v1/checkout/sessions', {
      mode: 'subscription',
      customer: cliente,
      client_reference_id: utente.id,
      line_items: [{ price: prezzo, quantity: 1 }],
      success_url: ritornoOk,
      cancel_url: ritornoAnnullato,
      metadata: { utente: utente.id },
      subscription_data: {
        metadata: { utente: utente.id },
        trial_period_days: abbonamento?.provaUsata ? undefined : PREZZI_PRO.giorniProva,
      },
    });
    d.log.info('checkout_creato', { intervallo, prova: !abbonamento?.provaUsata });
    return { url: sessione.url };
  });
}
