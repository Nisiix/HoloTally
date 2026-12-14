/** Risposte JSON ed errori uniformi `{ errore: { codice, messaggio? } }` per tutte le API (gestori riusati dal Worker). */
import { intestazioniCors, type ConfigCors } from './cors.ts';
import type { Log } from './log.ts';

export const STATO_HTTP = {
  non_autenticato: 401,
  input_non_valido: 400,
  limite_wallet: 409,
  firma_non_valida: 400,
  nonce_scaduto: 410,
  troppe_richieste: 429,
  servizio_non_configurato: 503,
  pro_non_attivo: 403,
  non_trovato: 404,
  errore_interno: 500,
} as const;

export type CodiceErrore = keyof typeof STATO_HTTP;

/** Errore previsto, mostrabile all'utente. Il messaggio non deve contenere dettagli interni. */
export class ErroreApi extends Error {
  readonly codice: CodiceErrore;
  readonly stato: number;
  readonly messaggioPubblico: string | undefined;

  constructor(codice: CodiceErrore, messaggioPubblico?: string) {
    super(messaggioPubblico ?? codice);
    this.name = 'ErroreApi';
    this.codice = codice;
    this.stato = STATO_HTTP[codice];
    this.messaggioPubblico = messaggioPubblico;
  }
}

const JSON_UTF8 = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

export function rispostaJson(dati: unknown, stato = 200, intestazioni: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(dati), { status: stato, headers: { ...JSON_UTF8, ...intestazioni } });
}

export function rispostaErrore(
  codice: CodiceErrore,
  messaggio?: string,
  intestazioni: Record<string, string> = {},
  stato: number = STATO_HTTP[codice],
): Response {
  const errore = messaggio === undefined ? { codice } : { codice, messaggio };
  return rispostaJson({ errore }, stato, intestazioni);
}

export type Metodo = 'GET' | 'POST';

export interface OpzioniGestore {
  metodi: readonly Metodo[];
  cors: ConfigCors;
  log: Log;
}

/**
 * Confine HTTP comune: CORS e preflight, metodo consentito, errori previsti e imprevisti, log della richiesta.
 * `azione` restituisce i dati della risposta 200, oppure una Response già pronta.
 */
export function gestisci(opz: OpzioniGestore, azione: (req: Request) => Promise<unknown>): (req: Request) => Promise<Response> {
  return async (req) => {
    const cors = intestazioniCors(req.headers.get('Origin'), opz.cors);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const inizio = Date.now();
    let risposta: Response;
    if (!(opz.metodi as readonly string[]).includes(req.method)) {
      risposta = rispostaErrore('input_non_valido', undefined, { ...cors, Allow: opz.metodi.join(', ') }, 405);
    } else {
      try {
        const dati = await azione(req);
        risposta = dati instanceof Response ? dati : rispostaJson(dati, 200, cors);
      } catch (e) {
        if (e instanceof ErroreApi) {
          risposta = rispostaErrore(e.codice, e.messaggioPubblico, cors);
        } else {
          // Solo il tipo dell'errore: il messaggio può contenere dati personali.
          opz.log.errore('errore_interno', { tipo: e instanceof Error ? e.name : typeof e });
          risposta = rispostaErrore('errore_interno', undefined, cors);
        }
      }
    }
    opz.log.info('richiesta', { metodo: req.method, stato: risposta.status, durataMs: Date.now() - inizio });
    return risposta;
  };
}
