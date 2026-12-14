/**
 * Richieste HTTP verso API pubbliche e pagine (Frankfurter, DefiLlama, metadati, regole dei pack)
 * e verso l'API interna del Worker: User-Agent generico, timeout, retry con attesa crescente su
 * 429/5xx/errori di rete. I messaggi d'errore non riportano l'URL né le intestazioni.
 */
import { ripulisciTesto } from './log.ts';

export const USER_AGENT = 'HoloTallyBot/0.1';

export interface OpzioniScarica {
  fetch?: typeof fetch;
  timeoutMs?: number;
  tentativi?: number;
  attesaBaseMs?: number;
  attendi?: (ms: number) => Promise<void>;
  /** 'json' (predefinito) o 'testo'. */
  formato?: 'json' | 'testo';
  intestazioni?: Record<string, string>;
  metodo?: 'GET' | 'POST' | 'PUT';
  corpo?: string;
  /** Legge il codice dalle risposte d'errore nel formato `{ errore: { codice, messaggio? } }` (API del Worker). */
  erroreJson?: boolean;
  /** Sostituisce la regola predefinita sui tentativi (429, 5xx, errori di rete). */
  ritenta?: (e: ErroreHttp) => boolean;
}

export class ErroreHttp extends Error {
  readonly stato: number | null;
  /** Codice d'errore dell'API, se la risposta lo riporta (solo con `erroreJson`). */
  readonly codice: string | null;
  constructor(messaggio: string, stato: number | null, codice: string | null = null) {
    super(messaggio);
    this.name = 'ErroreHttp';
    this.stato = stato;
    this.codice = codice;
  }
}

const attesaReale = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const ritentabile = (e: ErroreHttp) => e.stato === null || e.stato === 429 || e.stato >= 500;

/** Errore da una risposta non riuscita; con `erroreJson` aggiunge codice e messaggio dell'API, ripuliti. */
async function erroreDaRisposta(r: Response, erroreJson: boolean): Promise<ErroreHttp> {
  if (!erroreJson) {
    await r.body?.cancel().catch(() => undefined);
    return new ErroreHttp(`HTTP ${r.status}`, r.status);
  }
  const corpo = await r.text().catch(() => '');
  let codice: string | null = null;
  let messaggio = '';
  try {
    const e = (JSON.parse(corpo) as { errore?: { codice?: unknown; messaggio?: unknown } }).errore;
    if (typeof e?.codice === 'string' && /^[a-z_]{1,50}$/.test(e.codice)) codice = e.codice;
    if (typeof e?.messaggio === 'string') messaggio = ripulisciTesto(e.messaggio).slice(0, 200);
  } catch {
    // Corpo non JSON (es. pagina d'errore della piattaforma): basta lo stato.
  }
  const testo = [`HTTP ${r.status}`, codice, messaggio].filter(Boolean).join(' ');
  return new ErroreHttp(testo, r.status, codice);
}

async function unaRichiesta(url: string, o: OpzioniScarica): Promise<Response> {
  const controllo = new AbortController();
  const timer = setTimeout(() => controllo.abort(), o.timeoutMs ?? 20_000);
  try {
    return await (o.fetch ?? globalThis.fetch)(url, {
      method: o.metodo ?? 'GET',
      headers: { 'user-agent': USER_AGENT, accept: o.formato === 'testo' ? 'text/html,text/plain' : 'application/json', ...o.intestazioni },
      ...(o.corpo !== undefined ? { body: o.corpo } : {}),
      signal: controllo.signal,
    });
  } catch {
    throw new ErroreHttp('Servizio non raggiungibile o timeout', null);
  } finally {
    clearTimeout(timer);
  }
}

export async function scarica<T = unknown>(url: string, o: OpzioniScarica = {}): Promise<T> {
  const tentativi = o.tentativi ?? 4;
  const attendi = o.attendi ?? attesaReale;
  const ritenta = o.ritenta ?? ritentabile;
  let ultimo: ErroreHttp | null = null;
  for (let i = 0; i < tentativi; i++) {
    if (i > 0) await attendi((o.attesaBaseMs ?? 1_000) * 2 ** (i - 1));
    try {
      const r = await unaRichiesta(url, o);
      if (!r.ok) throw await erroreDaRisposta(r, o.erroreJson === true);
      return (o.formato === 'testo' ? await r.text() : await r.json()) as T;
    } catch (e) {
      ultimo = e instanceof ErroreHttp ? e : new ErroreHttp('Risposta non leggibile', null);
      if (!ritenta(ultimo)) throw ultimo;
    }
  }
  throw ultimo ?? new ErroreHttp('Nessun tentativo eseguito', null);
}
