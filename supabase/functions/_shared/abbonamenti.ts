/** Abbonamento Pro dell'utente (tabella abbonamenti) e percorsi dell'app usati da Stripe. */
import { urlApp } from './url-app.ts';
import type { ClientStripe } from './stripe.ts';

export interface Abbonamento {
  stato: string | null;
  intervallo: 'mese' | 'anno' | null;
  scadenza: string | null;
  provaFino: string | null;
  provaUsata: boolean;
  stripeCustomer: string | null;
  stripeSubscription: string | null;
}

export interface RepoAbbonamenti {
  leggi(utente: string): Promise<Abbonamento | null>;
  /** Crea o aggiorna la riga dell'utente con il cliente Stripe. */
  salvaCliente(utente: string, cliente: string): Promise<void>;
}

/** Pagina dell'app dove si torna da Checkout e dal portale (sezione Piano delle impostazioni). */
export const PERCORSO_ABBONAMENTO = '/app/impostazioni';

/** Stati Stripe con un abbonamento ancora in corso: un secondo checkout creerebbe un doppio addebito. */
export const STATI_IN_CORSO: readonly string[] = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete'];

export async function sessionePortale(stripe: ClientStripe, cliente: string, appUrl: string | undefined): Promise<string> {
  const s = await stripe.richiesta<{ url: string }>('POST', '/v1/billing_portal/sessions', {
    customer: cliente,
    return_url: urlApp(appUrl, PERCORSO_ABBONAMENTO),
  });
  return s.url;
}
