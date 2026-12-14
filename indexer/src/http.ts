/**
 * GET HTTP verso API pubbliche e pagine (Frankfurter, DefiLlama, metadati, regole dei pack):
 * User-Agent generico, timeout, retry con attesa crescente su 429/5xx/errori di rete.
 * I messaggi d'errore non riportano l'URL.
 */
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
  metodo?: 'GET' | 'POST';
  corpo?: string;
}

export class ErroreHttp extends Error {
  readonly stato: number | null;
  constructor(messaggio: string, stato: number | null) {
    super(messaggio);
    this.name = 'ErroreHttp';
    this.stato = stato;
  }
}

const attesaReale = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const ritentabile = (stato: number | null) => stato === null || stato === 429 || stato >= 500;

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
  let ultimo: ErroreHttp | null = null;
  for (let i = 0; i < tentativi; i++) {
    if (i > 0) await attendi((o.attesaBaseMs ?? 1_000) * 2 ** (i - 1));
    try {
      const r = await unaRichiesta(url, o);
      if (!r.ok) {
        await r.body?.cancel().catch(() => undefined);
        throw new ErroreHttp(`HTTP ${r.status}`, r.status);
      }
      return (o.formato === 'testo' ? await r.text() : await r.json()) as T;
    } catch (e) {
      ultimo = e instanceof ErroreHttp ? e : new ErroreHttp('Risposta non leggibile', null);
      if (!ritentabile(ultimo.stato)) throw ultimo;
    }
  }
  throw ultimo ?? new ErroreHttp('Nessun tentativo eseguito', null);
}
