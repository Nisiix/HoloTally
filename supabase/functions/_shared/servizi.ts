/** Servizi esterni configurati dalle variabili d'ambiente (solo index.ts). null = non configurato. */
import { env } from './ambiente.ts';
import { creaMittenteResend, type MittenteEmail } from './email.ts';
import { conTimeout } from './rete.ts';
import { creaClientStripe, type ClientStripe } from './stripe.ts';

export const fetchEsterno = conTimeout(fetch, 10_000);

export function stripeDaEnv(): ClientStripe | null {
  const chiave = env('STRIPE_SECRET_KEY');
  return chiave ? creaClientStripe({ chiave, fetch: fetchEsterno }) : null;
}

export function emailDaEnv(): MittenteEmail | null {
  const chiave = env('RESEND_API_KEY');
  const mittente = env('EMAIL_MITTENTE');
  return chiave && mittente ? creaMittenteResend({ chiave, mittente, fetch: fetchEsterno }) : null;
}
