import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoAvvisi } from '../_shared/repository.ts';
import { emailDaEnv } from '../_shared/servizi.ts';
import { clientServizio } from '../_shared/supabase.ts';
import { pushDaEnv } from '../_shared/webpush.ts';
import { creaGestoreAvvisi } from './gestore.ts';

const db = clientServizio();
const log = creaLog('avvisi');
const push = await pushDaEnv().catch(() => {
  log.errore('vapid_non_valide');
  return null;
});

Deno.serve(
  creaGestoreAvvisi({
    cors: configCors(),
    log,
    chiaveServizio: env('SUPABASE_SERVICE_ROLE_KEY'),
    repo: repoAvvisi(db),
    email: emailDaEnv(),
    push,
    appUrl: env('APP_URL'),
  }),
);
