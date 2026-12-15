/**
 * Applicazione del Worker: instrada /api verso auth, dati, funzioni, webhook e API interna;
 * il resto va al sito statico (che di norma non passa di qui: run_worker_first vale solo per /api/*).
 * Esegue anche i lavori pianificati (Cron Trigger).
 */
import { creaLog, type Log } from '../../supabase/functions/_shared/log.ts';
import { origineApp, type Dipendenze, type Env } from './ambiente.ts';
import { authPer, PERCORSO_AUTH } from './auth/index.ts';
import { creaCtx, type Ctx } from './contesto.ts';
import { pulisciNonce } from './dati/index.ts';
import { conSicurezza, errore, rispostaDaErrore, Router } from './http.ts';
import { gestisciAuth } from './rotte/auth.ts';
import { rotteDati } from './rotte/dati.ts';
import { rotteFunzioni } from './rotte/funzioni.ts';
import { rotteIndicizzatore } from './rotte/indicizzatore.ts';
import { eseguiAvvisi } from './servizi/avvisi.ts';
import { eseguiAvvisiSeguitiDaEnv } from './servizi/avvisi-seguiti.ts';

/**
 * Cron Trigger (wrangler.jsonc): avvisi dei limiti ogni 15 minuti, avvisi di carte e pack seguiti ogni
 * 15 minuti sfasati di 7 (ogni giro ha i propri limiti di CPU e di richieste), pulizia dei nonce una volta al giorno.
 */
export const CRON_AVVISI = '*/15 * * * *';
export const CRON_SEGUITI = '7,22,37,52 * * * *';
export const CRON_PULIZIA = '17 3 * * *';

const router = rotteIndicizzatore(rotteFunzioni(rotteDati(new Router<Ctx>())));

/** Corpo massimo accettato da qualsiasi rotta (l'API interna ne usa fino a 1 MB). */
export const MAX_CORPO_RICHIESTA = 1_100_000;
const METODI_SICURI = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Controlli prima delle rotte: corpo dichiarato troppo grande, e per le scritture dell'app
 * (/api/dati, /api/funzioni) un'intestazione Origin diversa da APP_URL (difesa CSRF oltre a SameSite=Lax).
 */
function controlloIniziale(req: Request, env: Env, percorso: string): Response | null {
  const lunghezza = Number(req.headers.get('Content-Length') ?? 0);
  if (lunghezza > MAX_CORPO_RICHIESTA) return errore('input_non_valido', { messaggio: 'Richiesta troppo grande.' });
  const origine = req.headers.get('Origin');
  const app = origineApp(env);
  const scritturaApp = !METODI_SICURI.has(req.method) && (percorso.startsWith('/api/dati/') || percorso.startsWith('/api/funzioni/'));
  if (scritturaApp && origine && app && origine !== app) return errore('non_autenticato', { stato: 403 });
  return null;
}

/** Area della richiesta per i log: mai il percorso intero (può contenere id o numeri di certificato). */
function area(percorso: string): string {
  return percorso.split('/').slice(1, 3).join('/');
}

export function creaWorker(parziali: Partial<Dipendenze> = {}) {
  const d: Dipendenze = {
    fetch: parziali.fetch ?? ((input, init) => fetch(input, init)),
    ora: parziali.ora ?? (() => new Date()),
    scrivi: parziali.scrivi ?? ((riga) => console.log(riga)),
  };

  async function api(req: Request, env: Env, url: URL, log: Log): Promise<Response> {
    const bloccata = controlloIniziale(req, env, url.pathname);
    if (bloccata) return bloccata;
    const ctx = creaCtx(req, env, d, log, authPer(env, d, log));
    try {
      if (url.pathname === PERCORSO_AUTH || url.pathname.startsWith(`${PERCORSO_AUTH}/`)) return await gestisciAuth(req, ctx, url);
      return (await router.gestisci(req, ctx, url)) ?? errore('non_trovato');
    } catch (e) {
      return rispostaDaErrore(e, log);
    }
  }

  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      const url = new URL(req.url);
      if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
        return env.ASSETS ? env.ASSETS.fetch(req) : errore('non_trovato');
      }
      const log = creaLog('api', d.scrivi);
      const inizio = Date.now();
      const risposta = conSicurezza(await api(req, env, url, log));
      log.info('richiesta', { metodo: req.method, area: area(url.pathname), stato: risposta.status, durataMs: Date.now() - inizio });
      return risposta;
    },

    async scheduled(controller: { cron: string }, env: Env): Promise<void> {
      const log = creaLog('pianificato', d.scrivi);
      try {
        if (controller.cron === CRON_PULIZIA) {
          log.info('nonce_puliti', { numero: await pulisciNonce(env.DB, d.ora()) });
        } else if (controller.cron === CRON_SEGUITI) {
          await eseguiAvvisiSeguitiDaEnv(env, d, log);
        } else {
          log.info('avvisi_eseguiti', { ...(await eseguiAvvisi(env, d, log)) });
        }
      } catch (e) {
        log.errore('lavoro_fallito', { cron: controller.cron, tipo: e instanceof Error ? e.name : typeof e });
        throw e;
      }
    },
  };
}
