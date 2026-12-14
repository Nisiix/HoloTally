import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoAbbonamenti } from '../_shared/repository.ts';
import { stripeDaEnv } from '../_shared/servizi.ts';
import { clientServizio, verificaToken } from '../_shared/supabase.ts';
import { creaGestoreStripePortale } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreStripePortale({
    cors: configCors(),
    log: creaLog('stripe-portale'),
    autentica: verificaToken(db),
    repo: repoAbbonamenti(db),
    stripe: stripeDaEnv(),
    appUrl: env('APP_URL'),
  }),
);
