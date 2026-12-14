import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { repoNonce } from '../_shared/repository.ts';
import { clientServizio, contatoreSupabase, verificaToken } from '../_shared/supabase.ts';
import { creaGestoreWalletNonce } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreWalletNonce({
    cors: configCors(),
    log: creaLog('wallet-nonce'),
    autentica: verificaToken(db),
    repo: repoNonce(db),
    contatore: contatoreSupabase(db),
    appUrl: env('APP_URL'),
  }),
);
