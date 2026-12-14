/** Contesto di ogni richiesta all'API: ambiente, dipendenze, log e utente della sessione. */
import { ErroreApi } from '../../supabase/functions/_shared/http.ts';
import type { Log } from '../../supabase/functions/_shared/log.ts';
import type { Dipendenze, Env } from './ambiente.ts';
import { utenteDaSessione, type Auth, type Utente } from './auth/index.ts';

export interface Ctx {
  env: Env;
  d: Dipendenze;
  log: Log;
  auth: Auth | null;
  /** Utente della sessione; `non_autenticato` (401) se manca. Letto una volta per richiesta. */
  utente(): Promise<Utente>;
}

export function creaCtx(req: Request, env: Env, d: Dipendenze, log: Log, auth: Auth | null): Ctx {
  let letto: Promise<Utente | null> | null = null;
  return {
    env,
    d,
    log,
    auth,
    async utente() {
      letto ??= utenteDaSessione(auth, req);
      const u = await letto;
      if (!u) throw new ErroreApi('non_autenticato');
      return u;
    },
  };
}
