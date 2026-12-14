import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoPushProva } from '../_shared/repository.ts';
import { clientServizio, contatoreSupabase, verificaToken } from '../_shared/supabase.ts';
import { pushDaEnv } from '../_shared/webpush.ts';
import { creaGestorePushProva } from './gestore.ts';

const db = clientServizio();
const log = creaLog('push-prova');
const push = await pushDaEnv().catch(() => {
  log.errore('vapid_non_valide');
  return null;
});

Deno.serve(
  creaGestorePushProva({
    cors: configCors(),
    log,
    autentica: verificaToken(db),
    contatore: contatoreSupabase(db),
    push,
    repo: repoPushProva(db),
    appUrl: env('APP_URL'),
  }),
);
