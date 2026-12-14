import { leggiAnteprima } from '../../../indexer/src/anteprima.ts';
import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { leggiRegistro } from '../_shared/repository.ts';
import { fetchEsterno } from '../_shared/servizi.ts';
import { clientServizio, contatoreSupabase } from '../_shared/supabase.ts';
import { creaGestoreAnteprima } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreAnteprima({
    cors: configCors(),
    log: creaLog('anteprima'),
    contatore: contatoreSupabase(db),
    sale: env('LIMITI_RICHIESTE_SALE'),
    rpc: { solana: env('SOLANA_RPC_URL'), polygon: env('POLYGON_RPC_URL'), base: env('BASE_RPC_URL') },
    fetch: fetchEsterno,
    leggiRegistro: leggiRegistro(db),
    leggiAnteprima,
  }),
);
