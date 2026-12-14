/** Servizi esterni configurati dall'ambiente del Worker. null = non configurato. */
import { creaMittenteResend, type MittenteEmail } from '../../../supabase/functions/_shared/email.ts';
import type { Log } from '../../../supabase/functions/_shared/log.ts';
import type { InvioPush } from '../../../supabase/functions/_shared/push.ts';
import { conTimeout } from '../../../supabase/functions/_shared/rete.ts';
import { creaClientStripe, type ClientStripe } from '../../../supabase/functions/_shared/stripe.ts';
import { valore, type Dipendenze, type Env } from '../ambiente.ts';
import { creaInvioPush } from './webpush.ts';

/** Timeout di 10 secondi per ogni chiamata esterna (Stripe, PSA, Resend, RPC, push). */
export function fetchEsterno(d: Dipendenze): typeof fetch {
  return conTimeout(d.fetch, 10_000);
}

export function stripeDa(env: Env, d: Dipendenze): ClientStripe | null {
  const chiave = valore(env, 'STRIPE_SECRET_KEY');
  return chiave ? creaClientStripe({ chiave, fetch: fetchEsterno(d) }) : null;
}

export function emailDa(env: Env, d: Dipendenze): MittenteEmail | null {
  const chiave = valore(env, 'RESEND_API_KEY');
  const mittente = valore(env, 'EMAIL_MITTENTE');
  return chiave && mittente ? creaMittenteResend({ chiave, mittente, fetch: fetchEsterno(d) }) : null;
}

export async function pushDa(env: Env, d: Dipendenze, log: Log): Promise<InvioPush | null> {
  const pubblica = valore(env, 'VAPID_PUBLIC_KEY');
  const privata = valore(env, 'VAPID_PRIVATE_KEY');
  const soggetto = valore(env, 'VAPID_SUBJECT');
  if (!pubblica || !privata || !soggetto) return null;
  try {
    return await creaInvioPush({ pubblica, privata, soggetto, fetch: fetchEsterno(d), ora: d.ora });
  } catch {
    log.errore('vapid_non_valide');
    return null;
  }
}
