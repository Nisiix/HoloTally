import { configCors, env } from '../_shared/ambiente.ts';
import { creaLog } from '../_shared/log.ts';
import { cachePsa, carteDaCertificato } from '../_shared/repository.ts';
import { fetchEsterno } from '../_shared/servizi.ts';
import { clientServizio, contatoreSupabase } from '../_shared/supabase.ts';
import { creaGestoreCertificato } from './gestore.ts';

const db = clientServizio();

Deno.serve(
  creaGestoreCertificato({
    cors: configCors(),
    log: creaLog('certificato'),
    contatore: contatoreSupabase(db),
    sale: env('LIMITI_RICHIESTE_SALE'),
    psaToken: env('PSA_API_TOKEN'),
    fetch: fetchEsterno,
    carteDaCertificato: carteDaCertificato(db),
    cache: cachePsa(db),
  }),
);
