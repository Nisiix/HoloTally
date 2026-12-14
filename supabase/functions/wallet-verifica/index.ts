import { configCors } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoVerifica } from '../_shared/repository.ts';
import { clientServizio, verificaToken } from '../_shared/supabase.ts';
import { creaGestoreWalletVerifica } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreWalletVerifica({
    cors: configCors(),
    log: creaLog('wallet-verifica'),
    autentica: verificaToken(db),
    repo: repoVerifica(db),
  }),
);
