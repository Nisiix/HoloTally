import { configCors } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { eliminaUtente, repoAbbonamenti } from '../_shared/repository.ts';
import { stripeDaEnv } from '../_shared/servizi.ts';
import { clientServizio, verificaToken } from '../_shared/supabase.ts';
import { creaGestoreAccountElimina } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreAccountElimina({
    cors: configCors(),
    log: creaLog('account-elimina'),
    autentica: verificaToken(db),
    repo: repoAbbonamenti(db),
    stripe: stripeDaEnv(),
    eliminaUtente: eliminaUtente(db),
  }),
);
