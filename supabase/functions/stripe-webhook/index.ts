import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoWebhook } from '../_shared/repository.ts';
import { stripeDaEnv } from '../_shared/servizi.ts';
import { clientServizio } from '../_shared/supabase.ts';
import { creaGestoreStripeWebhook } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreStripeWebhook({
    cors: configCors(),
    log: creaLog('stripe-webhook'),
    segreto: env('STRIPE_WEBHOOK_SECRET'),
    stripe: stripeDaEnv(),
    repo: repoWebhook(db),
  }),
);
