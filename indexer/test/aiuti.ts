/** Strumenti condivisi dai test: finto fetch JSON-RPC e lettura delle fixture. */
import { readdirSync, readFileSync } from 'node:fs';
import type { InfoFirma, TransazioneSolana } from '../src/rpc/tipi-solana.ts';
import { join } from 'node:path';

export const CARTELLA_FIXTURE = join(import.meta.dirname, 'fixtures');

export function leggiFixture<T = unknown>(nome: string): T {
  return JSON.parse(readFileSync(join(CARTELLA_FIXTURE, nome), 'utf8')) as T;
}

export interface RichiestaRegistrata {
  url: string;
  metodo: string;
  parametri: unknown;
}

export type Gestore = (metodo: string, parametri: any[], url: string) => unknown;

/**
 * Finto nodo JSON-RPC: per ogni chiamata invoca il gestore, che restituisce il `result`
 * oppure lancia `{ rpcErrore: { code, message } }` o `{ http: 429 }` per simulare gli errori.
 */
export function fintoNodo(gestore: Gestore): { fetch: typeof fetch; richieste: RichiestaRegistrata[] } {
  const richieste: RichiestaRegistrata[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const corpo = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string; params: any[] };
    richieste.push({ url, metodo: corpo.method, parametri: corpo.params });
    try {
      const result = await gestore(corpo.method, corpo.params, url);
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: corpo.id, result }), { status: 200 });
    } catch (e) {
      const errore = e as { rpcErrore?: { code: number; message: string }; http?: number };
      if (errore.http) return new Response('errore', { status: errore.http });
      if (errore.rpcErrore) {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: corpo.id, error: errore.rpcErrore }), { status: 200 });
      }
      throw e;
    }
  }) as typeof fetch;
  return { fetch: f, richieste };
}

export const senzaAttesa = async (): Promise<void> => {};

/** Nodo Solana finto costruito dalle fixture. */
export function nodoSolana(firmePer?: Record<string, InfoFirma[]>) {
  const A = leggiFixture<Record<string, string>>('indirizzi.json');
  firmePer ??= {
    [A.utenteSol!]: leggiFixture('solana/firme-utente.json'),
    [A.ataUtenteUsdc!]: leggiFixture('solana/firme-conto-usdc.json'),
  };
  const elenco = firmePer;
  const transazioni = new Map<string, TransazioneSolana>();
  for (const f of readdirSync(join(CARTELLA_FIXTURE, 'solana')).filter((n) => !n.startsWith('firme'))) {
    const t = leggiFixture<TransazioneSolana>(`solana/${f}`);
    transazioni.set(t.transaction.signatures[0]!, t);
  }
  return fintoNodo((metodo, p) => {
    if (metodo === 'getTokenAccountsByOwner') return { value: p[0] === A.utenteSol ? [{ pubkey: A.ataUtenteUsdc }] : [] };
    if (metodo === 'getTransaction') return transazioni.get(p[0] as string) ?? null;
    if (metodo === 'getSignaturesForAddress') {
      const { before, until, limit } = p[1] as { before?: string; until?: string; limit: number };
      let lista = elenco[p[0] as string] ?? [];
      if (until) { const i = lista.findIndex((f) => f.signature === until); if (i >= 0) lista = lista.slice(0, i); }
      const inizio = before ? lista.findIndex((f) => f.signature === before) + 1 : 0;
      return lista.slice(inizio, inizio + limit);
    }
    throw new Error(`metodo inatteso ${metodo}`);
  });
}

/** Filtro eth_getLogs applicato a log di fixture, come farebbe un nodo. */
export function logCorrispondenti(
  log: readonly { address: string; topics: string[]; blockNumber: string }[],
  f: { address: string[]; topics: Array<string | string[] | null>; fromBlock: string; toBlock: string },
) {
  return log.filter(
    (l) =>
      f.address.includes(l.address) &&
      Number(l.blockNumber) >= Number(f.fromBlock) && Number(l.blockNumber) <= Number(f.toBlock) &&
      f.topics.every((t, i) => t === null || (Array.isArray(t) ? t.includes(l.topics[i]!) : t === l.topics[i])),
  );
}
