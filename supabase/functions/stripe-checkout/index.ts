import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoAbbonamenti } from '../_shared/repository.ts';
import { stripeDaEnv } from '../_shared/servizi.ts';
import { clientServizio, proAttivo, verificaToken } from '../_shared/supabase.ts';
import { creaGestoreStripeCheckout } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreStripeCheckout({
    cors: configCors(),
    log: creaLog('stripe-checkout'),
    autentica: verificaToken(db),
    proAttivo: () => proAttivo(db),
    repo: repoAbbonamenti(db),
    stripe: stripeDaEnv(),
    prezzi: { mese: env('STRIPE_PRICE_MENSILE'), anno: env('STRIPE_PRICE_ANNUALE') },
    appUrl: env('APP_URL'),
  }),
);
