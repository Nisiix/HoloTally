/**
 * Client HTTP dell'API del Worker (`/api`, stessa origine dell'app). La sessione è un cookie
 * httpOnly: nessun token nel browser, le richieste partono con `credentials: 'same-origin'`.
 * Ogni errore diventa un `ErroreServizio` con un codice noto, senza dettagli interni.
 */
import { codiceDaRisposta, ErroreServizio, massimoDalCorpo } from './errori.ts';

/** L'API è servita dallo stesso Worker dell'app, alla radice del dominio. */
export const PERCORSO_API = '/api';

const TIMEOUT_MS = 20_000;

export type MetodoHttp = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface OpzioniRichiesta {
  /** Corpo JSON (anche per DELETE, ad esempio l'endpoint push che non va mai nell'URL). */
  corpo?: unknown;
  /** Parametri di query; quelli undefined o null sono omessi. */
  query?: Record<string, string | number | null | undefined>;
}

function url(percorso: string, query: OpzioniRichiesta['query']): string {
  const parametri = new URLSearchParams();
  for (const [nome, valore] of Object.entries(query ?? {})) {
    if (valore !== undefined && valore !== null) parametri.set(nome, String(valore));
  }
  const coda = parametri.toString();
  return `${PERCORSO_API}${percorso}${coda ? `?${coda}` : ''}`;
}

async function leggiCorpo(risposta: Response): Promise<unknown> {
  const testo = await risposta.text();
  if (!testo) return null;
  try {
    return JSON.parse(testo) as unknown;
  } catch {
    return null;
  }
}

/** Chiama `/api<percorso>` e restituisce il JSON della risposta (null per 204 o corpo vuoto). */
export async function chiamaApi<T>(metodo: MetodoHttp, percorso: string, opzioni: OpzioniRichiesta = {}): Promise<T> {
  const controllo = new AbortController();
  const timer = setTimeout(() => controllo.abort(), TIMEOUT_MS);
  try {
    const conCorpo = opzioni.corpo !== undefined;
    const risposta = await fetch(url(percorso, opzioni.query), {
      method: metodo,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(conCorpo ? { 'Content-Type': 'application/json' } : {}) },
      body: conCorpo ? JSON.stringify(opzioni.corpo) : undefined,
      signal: controllo.signal,
    });
    const corpo = await leggiCorpo(risposta);
    if (!risposta.ok) throw new ErroreServizio(codiceDaRisposta(risposta.status, corpo), undefined, { massimo: massimoDalCorpo(corpo) });
    return corpo as T;
  } catch (e) {
    if (e instanceof ErroreServizio) throw e;
    // Timeout o rete assente: fetch rifiuta senza risposta.
    throw new ErroreServizio('rete');
  } finally {
    clearTimeout(timer);
  }
}
