/**
 * Confine HTTP dell'API: router minimo, risposte JSON, intestazioni di sicurezza e traduzione
 * degli errori nel formato che l'app già comprende: `{ errore: { codice, messaggio? } }`.
 */
import { ErroreApi, STATO_HTTP } from '../../supabase/functions/_shared/http.ts';
import type { Log } from '../../supabase/functions/_shared/log.ts';
import { ErroreDati, type CodiceErroreDati } from './dati/errori.ts';

/** Stato HTTP di ogni codice d'errore: quelli dei gestori più quelli nati dal database. */
export const STATO_ERRORE: Readonly<Record<string, number>> = {
  ...STATO_HTTP,
  numero_limiti: 409,
  limite_solo_pro: 403,
  prova_gia_usata: 409,
  wallet_duplicato: 409,
  numero_massimo: 409,
} satisfies Record<CodiceErroreDati | keyof typeof STATO_HTTP, number>;

/** Intestazioni di sicurezza di tutte le risposte dell'API (le pagine statiche usano app/public/_headers). */
export const INTESTAZIONI_SICUREZZA: Readonly<Record<string, string>> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export function json(dati: unknown, stato = 200, intestazioni: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(dati), {
    status: stato,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...intestazioni },
  });
}

export function vuota(stato = 204): Response {
  return new Response(null, { status: stato, headers: { 'Cache-Control': 'no-store' } });
}

export function errore(codice: string, opzioni: { messaggio?: string; stato?: number; extra?: Record<string, unknown> } = {}): Response {
  const corpo: Record<string, unknown> = { codice, ...opzioni.extra };
  if (opzioni.messaggio !== undefined) corpo.messaggio = opzioni.messaggio;
  return json({ errore: corpo }, opzioni.stato ?? STATO_ERRORE[codice] ?? 500);
}

/**
 * Converte un'eccezione in risposta. Errori previsti (ErroreApi, ErroreDati) con il loro codice;
 * tutto il resto è `errore_interno`, registrato con il solo tipo (il messaggio può contenere dati personali).
 */
export function rispostaDaErrore(e: unknown, log: Log): Response {
  if (e instanceof ErroreApi) return errore(e.codice, e.messaggioPubblico === undefined ? {} : { messaggio: e.messaggioPubblico });
  if (e instanceof ErroreDati) return errore(e.codice, e.massimo === null ? {} : { extra: { massimo: e.massimo } });
  log.errore('errore_interno', { tipo: e instanceof Error ? e.name : typeof e });
  return errore('errore_interno');
}

/** Aggiunge le intestazioni di sicurezza (senza toccare quelle già presenti, come Set-Cookie). */
export function conSicurezza(risposta: Response): Response {
  const r = new Response(risposta.body, risposta);
  for (const [nome, v] of Object.entries(INTESTAZIONI_SICUREZZA)) if (!r.headers.has(nome)) r.headers.set(nome, v);
  return r;
}

// ───────────── Router ─────────────

export type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface Contesto<C> {
  req: Request;
  url: URL;
  parametri: Record<string, string>;
  /** Contesto dell'applicazione (ambiente, dipendenze, utente…). */
  c: C;
}

export type Azione<C> = (x: Contesto<C>) => Promise<Response> | Response;

interface Rotta<C> {
  metodo: Metodo;
  segmenti: string[];
  azione: Azione<C>;
}

/**
 * Router minimo: percorsi con segmenti fissi e parametri `:nome` (un segmento, decodificato).
 * Percorso noto con metodo diverso → 405 con `Allow`; percorso sconosciuto → null (il chiamante decide).
 */
export class Router<C> {
  readonly #rotte: Rotta<C>[] = [];

  aggiungi(metodo: Metodo, percorso: string, azione: Azione<C>): this {
    this.#rotte.push({ metodo, segmenti: percorso.split('/').filter(Boolean), azione });
    return this;
  }

  get(p: string, a: Azione<C>): this {
    return this.aggiungi('GET', p, a);
  }
  post(p: string, a: Azione<C>): this {
    return this.aggiungi('POST', p, a);
  }
  put(p: string, a: Azione<C>): this {
    return this.aggiungi('PUT', p, a);
  }
  patch(p: string, a: Azione<C>): this {
    return this.aggiungi('PATCH', p, a);
  }
  delete(p: string, a: Azione<C>): this {
    return this.aggiungi('DELETE', p, a);
  }

  /** Cerca la rotta: `{ azione, parametri }`, `{ consentiti }` se il metodo non è previsto, o null. */
  trova(metodo: string, percorso: string): { azione: Azione<C>; parametri: Record<string, string> } | { consentiti: Metodo[] } | null {
    const parti = percorso.split('/').filter(Boolean);
    const consentiti: Metodo[] = [];
    for (const r of this.#rotte) {
      const parametri = confronta(r.segmenti, parti);
      if (!parametri) continue;
      if (r.metodo === metodo || (metodo === 'HEAD' && r.metodo === 'GET')) return { azione: r.azione, parametri };
      consentiti.push(r.metodo);
    }
    return consentiti.length ? { consentiti } : null;
  }

  async gestisci(req: Request, c: C, url = new URL(req.url)): Promise<Response | null> {
    const trovata = this.trova(req.method, url.pathname);
    if (!trovata) return null;
    if ('consentiti' in trovata) {
      const r = errore('input_non_valido', { stato: 405 });
      r.headers.set('Allow', [...new Set(trovata.consentiti)].join(', '));
      return r;
    }
    return trovata.azione({ req, url, parametri: trovata.parametri, c });
  }
}

function confronta(modello: string[], parti: string[]): Record<string, string> | null {
  if (modello.length !== parti.length) return null;
  const parametri: Record<string, string> = {};
  for (let i = 0; i < modello.length; i++) {
    const m = modello[i]!;
    const p = parti[i]!;
    if (m.startsWith(':')) {
      let decodificato: string;
      try {
        decodificato = decodeURIComponent(p);
      } catch {
        return null;
      }
      parametri[m.slice(1)] = decodificato;
    } else if (m !== p) {
      return null;
    }
  }
  return parametri;
}
