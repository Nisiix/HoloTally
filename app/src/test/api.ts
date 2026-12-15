/**
 * API del Worker simulata nei test dei componenti (come e2e/api.ts per Playwright): le chiavi sono
 * `METODO /api/percorso` senza query; il valore è il corpo JSON, una Response o una funzione che li
 * restituisce. Un percorso senza risposta prevista risponde 404 non_trovato.
 */
import { vi } from 'vitest';

export interface ChiamataApi {
  metodo: string;
  percorso: string;
  query: string;
  corpo: unknown;
}

export type RispostaApi = unknown | ((chiamata: ChiamataApi) => unknown);

export function rispostaErrore(stato: number, codice: string, extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ errore: { codice, ...extra } }), { status: stato, headers: { 'Content-Type': 'application/json' } });
}

export function simulaApi(risposte: Record<string, RispostaApi>): ChiamataApi[] {
  const chiamate: ChiamataApi[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (indirizzo: string, init?: RequestInit) => {
      const url = new URL(indirizzo, 'http://localhost');
      const chiamata: ChiamataApi = {
        metodo: init?.method ?? 'GET',
        percorso: url.pathname,
        query: url.search,
        corpo: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      chiamate.push(chiamata);
      const voce = risposte[`${chiamata.metodo} ${chiamata.percorso}`];
      if (voce === undefined) return rispostaErrore(404, 'non_trovato');
      const esito = await (typeof voce === 'function' ? (voce as (c: ChiamataApi) => unknown)(chiamata) : voce);
      if (esito instanceof Response) return esito.clone();
      return new Response(JSON.stringify(esito ?? null), { status: 200 });
    }),
  );
  return chiamate;
}

/** Risposta 204 senza corpo (scritture riuscite). */
export const senzaCorpo = (): Response => new Response(null, { status: 204 });

/** Risposta che non arriva mai: la pagina resta nello stato di caricamento. */
export const maiRisposta = (): Promise<never> => new Promise(() => undefined);

/** Risposte del piano: `pro` con il Pro attivo, `free` con il Pro attivo o spento (`proAttivo`). */
export function rispostePiano(piano: 'free' | 'pro', proAttivo = piano === 'pro'): Record<string, RispostaApi> {
  return {
    'GET /api/dati/piano': { piano },
    'GET /api/dati/pro-attivo': { proAttivo },
    'GET /api/dati/abbonamento': null,
  };
}

/** Chiamate di scrittura, nel formato `METODO /percorso`. */
export function scritture(chiamate: readonly ChiamataApi[]): string[] {
  return chiamate.filter((c) => c.metodo !== 'GET').map((c) => `${c.metodo} ${c.percorso}`);
}
