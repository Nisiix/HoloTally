/**
 * Banco di prova dell'API: Worker con D1 su node:sqlite, ambiente di prova e fetch finta che
 * registra le chiamate esterne (Resend, Stripe, RPC, push) senza rete. `accedi` percorre il vero
 * flusso di Better Auth: invio del codice, lettura dall'email finta, verifica, cookie di sessione.
 */
import type { Env } from '../src/ambiente.ts';
import { creaWorker } from '../src/app.ts';
import { creaDatabase, type D1Doppio } from './d1.ts';

export const APP_URL = 'https://holotally.esempio.dev';
export const TOKEN_INDICIZZATORE = 'token-indicizzatore-di-prova-1234567890';

export interface ChiamataEsterna {
  url: string;
  metodo: string;
  intestazioni: Headers;
  corpo: string;
}

export type RispostaFinta = (c: ChiamataEsterna) => Response | Promise<Response>;

export interface Banco {
  doppio: D1Doppio;
  db: D1Database;
  env: Env;
  worker: ReturnType<typeof creaWorker>;
  chiamate: ChiamataEsterna[];
  log: string[];
  /** Risposte finte per host (es. 'api.stripe.com'); senza voce: 200 `{}`. */
  risposte: Map<string, RispostaFinta>;
  ora: { valore: Date };
  richiesta(metodo: string, percorso: string, o?: { corpo?: unknown; cookie?: string; intestazioni?: Record<string, string> }): Promise<Response>;
  accedi(email: string): Promise<{ cookie: string; id: string }>;
}

let banchi = 0;

export function creaBanco(variabili: Partial<Env> = {}): Banco {
  const { doppio, db } = creaDatabase();
  const chiamate: ChiamataEsterna[] = [];
  const log: string[] = [];
  const risposte = new Map<string, RispostaFinta>();
  const ora = { valore: new Date() };
  // IP diverso per ogni banco: il limite in memoria di Better Auth è condiviso nel processo.
  const n = ++banchi;
  const ip = `198.51.${Math.floor(n / 250)}.${(n % 250) + 1}`;
  const env: Env = {
    DB: db,
    APP_URL,
    BETTER_AUTH_SECRET: 'segreto-di-prova-better-auth-0123456789abcdef',
    RESEND_API_KEY: 're_prova',
    EMAIL_MITTENTE: 'HoloTally <avvisi@esempio.dev>',
    LIMITI_RICHIESTE_SALE: 'sale-di-prova',
    INDICIZZATORE_TOKEN: TOKEN_INDICIZZATORE,
    ...variabili,
  };
  const fetchFinta: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    const c: ChiamataEsterna = { url: req.url, metodo: req.method, intestazioni: req.headers, corpo: await req.text() };
    chiamate.push(c);
    const finta = risposte.get(new URL(req.url).host);
    return finta ? finta(c) : new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const worker = creaWorker({ fetch: fetchFinta, ora: () => ora.valore, scrivi: (riga) => log.push(riga) });

  async function richiesta(metodo: string, percorso: string, o: { corpo?: unknown; cookie?: string; intestazioni?: Record<string, string> } = {}) {
    const intestazioni: Record<string, string> = { Origin: APP_URL, 'cf-connecting-ip': ip, ...o.intestazioni };
    if (o.cookie) intestazioni.Cookie = o.cookie;
    let body: string | undefined;
    if (o.corpo !== undefined) {
      body = typeof o.corpo === 'string' ? o.corpo : JSON.stringify(o.corpo);
      intestazioni['Content-Type'] ??= 'application/json';
    }
    return worker.fetch(new Request(`${APP_URL}${percorso}`, { method: metodo, headers: intestazioni, body }), env);
  }

  async function accedi(email: string) {
    const prima = chiamate.length;
    const invio = await richiesta('POST', '/api/auth/email-otp/send-verification-otp', { corpo: { email, type: 'sign-in' } });
    if (invio.status !== 200) throw new Error(`Invio del codice: ${invio.status} ${await invio.text()}`);
    const email_ = chiamate.slice(prima).find((c) => c.url === 'https://api.resend.com/emails');
    const codice = /\b(\d{6})\b/.exec((JSON.parse(email_!.corpo) as { text: string }).text)![1]!;
    const verifica = await richiesta('POST', '/api/auth/sign-in/email-otp', { corpo: { email, otp: codice } });
    if (verifica.status !== 200) throw new Error(`Verifica del codice: ${verifica.status}`);
    const cookie = verifica.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const { user } = (await verifica.json()) as { user: { id: string } };
    return { cookie, id: user.id };
  }

  return { doppio, db, env, worker, chiamate, log, risposte, ora, richiesta, accedi };
}

export async function corpo<T = unknown>(r: Response): Promise<T> {
  return (await r.json()) as T;
}
