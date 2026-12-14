/**
 * Trasporto JSON-RPC 2.0 su HTTP con timeout, retry con attesa crescente (429, 5xx, errori di rete,
 * limiti di frequenza) e limite di concorrenza. Compatibile con Node e Deno: usa solo `fetch`.
 * L'URL del nodo spesso contiene la chiave del provider: non compare mai nei messaggi d'errore.
 */
import { Limitatore } from './limitatore.ts';

export interface OpzioniTrasporto {
  url: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  tentativi?: number;
  attesaBaseMs?: number;
  concorrenza?: number;
  /** Sostituibile nei test per non attendere davvero. */
  attendi?: (ms: number) => Promise<void>;
}

export class ErroreRpc extends Error {
  readonly codice: number | null;
  readonly stato: number | null;
  readonly ritentabile: boolean;

  constructor(messaggio: string, dettagli: { codice?: number | null; stato?: number | null; ritentabile?: boolean } = {}) {
    super(messaggio);
    this.name = 'ErroreRpc';
    this.codice = dettagli.codice ?? null;
    this.stato = dettagli.stato ?? null;
    this.ritentabile = dettagli.ritentabile ?? false;
  }
}

const LIMITE_FREQUENZA = /rate.?limit|too many requests|exceeded.*(capacity|quota)|-32005/i;

const attesaReale = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class TrasportoJsonRpc {
  readonly #url: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  readonly #tentativi: number;
  readonly #attesaBaseMs: number;
  readonly #attendi: (ms: number) => Promise<void>;
  readonly #limitatore: Limitatore;
  #id = 0;
  /** Attesa suggerita dall'ultimo header Retry-After, in millisecondi. */
  #dopo = 0;

  constructor(o: OpzioniTrasporto) {
    this.#url = o.url;
    this.#fetch = o.fetch ?? globalThis.fetch.bind(globalThis);
    this.#timeoutMs = o.timeoutMs ?? 20_000;
    this.#tentativi = o.tentativi ?? 5;
    this.#attesaBaseMs = o.attesaBaseMs ?? 500;
    this.#attendi = o.attendi ?? attesaReale;
    this.#limitatore = new Limitatore(o.concorrenza ?? 4);
  }

  chiama<T>(metodo: string, parametri: unknown[] | Record<string, unknown>): Promise<T> {
    return this.#limitatore.esegui(() => this.#conRetry<T>(metodo, parametri));
  }

  async #conRetry<T>(metodo: string, parametri: unknown[] | Record<string, unknown>): Promise<T> {
    let ultimo: ErroreRpc | null = null;
    for (let tentativo = 0; tentativo < this.#tentativi; tentativo++) {
      if (tentativo > 0) {
        const attesa = ultimo?.stato === 429 && this.#dopo > 0 ? this.#dopo : this.#attesaBaseMs * 2 ** (tentativo - 1);
        await this.#attendi(attesa + Math.floor(Math.random() * this.#attesaBaseMs * 0.1));
      }
      try {
        return await this.#unaChiamata<T>(metodo, parametri);
      } catch (e) {
        ultimo = e instanceof ErroreRpc ? e : new ErroreRpc(`${metodo}: errore di rete`, { ritentabile: true });
        if (!ultimo.ritentabile) throw ultimo;
      }
    }
    throw ultimo ?? new ErroreRpc(`${metodo}: nessun tentativo eseguito`);
  }

  async #unaChiamata<T>(metodo: string, parametri: unknown[] | Record<string, unknown>): Promise<T> {
    const controllo = new AbortController();
    const timer = setTimeout(() => controllo.abort(), this.#timeoutMs);
    let risposta: Response;
    try {
      risposta = await this.#fetch(this.#url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++this.#id, method: metodo, params: parametri }),
        signal: controllo.signal,
      });
    } catch {
      throw new ErroreRpc(`${metodo}: nodo non raggiungibile o timeout`, { ritentabile: true });
    } finally {
      clearTimeout(timer);
    }
    if (risposta.status === 429 || risposta.status >= 500) {
      this.#dopo = Number(risposta.headers.get('retry-after') ?? 0) * 1000;
      await risposta.body?.cancel().catch(() => undefined);
      throw new ErroreRpc(`${metodo}: HTTP ${risposta.status}`, { stato: risposta.status, ritentabile: true });
    }
    if (!risposta.ok) {
      await risposta.body?.cancel().catch(() => undefined);
      throw new ErroreRpc(`${metodo}: HTTP ${risposta.status}`, { stato: risposta.status });
    }
    let corpo: { result?: T; error?: { code?: number; message?: string } };
    try {
      corpo = (await risposta.json()) as typeof corpo;
    } catch {
      throw new ErroreRpc(`${metodo}: risposta non JSON`, { ritentabile: true });
    }
    if (corpo.error) {
      const messaggio = String(corpo.error.message ?? 'errore sconosciuto');
      throw new ErroreRpc(`${metodo}: ${messaggio}`, {
        codice: corpo.error.code ?? null,
        ritentabile: LIMITE_FREQUENZA.test(`${messaggio} ${corpo.error.code ?? ''}`),
      });
    }
    return corpo.result as T;
  }
}
