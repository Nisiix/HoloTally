import { describe, expect, it } from 'vitest';
import { ErroreRpc, TrasportoJsonRpc } from '../src/rpc/trasporto.ts';
import { Limitatore } from '../src/rpc/limitatore.ts';
import { fintoNodo, senzaAttesa } from './aiuti.ts';

describe('TrasportoJsonRpc', () => {
  it('invia una richiesta JSON-RPC 2.0 e restituisce il result', async () => {
    const nodo = fintoNodo((metodo, parametri) => ({ metodo, parametri }));
    const t = new TrasportoJsonRpc({ url: 'https://nodo.test/chiave-segreta', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(t.chiama('getSlot', [1])).resolves.toEqual({ metodo: 'getSlot', parametri: [1] });
    expect(nodo.richieste).toHaveLength(1);
  });

  it('ritenta su 429 e 5xx con attesa crescente, poi riesce', async () => {
    let chiamate = 0;
    const attese: number[] = [];
    const nodo = fintoNodo(() => {
      chiamate++;
      if (chiamate === 1) throw { http: 429 };
      if (chiamate === 2) throw { http: 503 };
      return 'ok';
    });
    const t = new TrasportoJsonRpc({
      url: 'https://nodo.test', fetch: nodo.fetch, attesaBaseMs: 100,
      attendi: async (ms) => { attese.push(ms); },
    });
    await expect(t.chiama('x', [])).resolves.toBe('ok');
    expect(chiamate).toBe(3);
    expect(attese[1]!).toBeGreaterThan(attese[0]!);
  });

  it('non ritenta gli errori JSON-RPC applicativi e li espone con il codice', async () => {
    let chiamate = 0;
    const nodo = fintoNodo(() => {
      chiamate++;
      throw { rpcErrore: { code: -32602, message: 'query exceeds max block range 2000' } };
    });
    const t = new TrasportoJsonRpc({ url: 'https://nodo.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const errore = await t.chiama('eth_getLogs', []).catch((e: unknown) => e);
    expect(errore).toBeInstanceOf(ErroreRpc);
    expect((errore as ErroreRpc).codice).toBe(-32602);
    expect(chiamate).toBe(1);
  });

  it('ritenta gli errori JSON-RPC di limite di frequenza', async () => {
    let chiamate = 0;
    const nodo = fintoNodo(() => {
      chiamate++;
      if (chiamate === 1) throw { rpcErrore: { code: -32005, message: 'rate limit exceeded' } };
      return 1;
    });
    const t = new TrasportoJsonRpc({ url: 'https://nodo.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(t.chiama('x', [])).resolves.toBe(1);
  });

  it('si arrende dopo i tentativi massimi e non mostra l\'URL (contiene la chiave)', async () => {
    const nodo = fintoNodo(() => { throw { http: 500 }; });
    const t = new TrasportoJsonRpc({ url: 'https://nodo.test/chiave-segreta', fetch: nodo.fetch, tentativi: 3, attendi: senzaAttesa });
    const errore = (await t.chiama('x', []).catch((e: unknown) => e)) as Error;
    expect(errore).toBeInstanceOf(ErroreRpc);
    expect(nodo.richieste).toHaveLength(3);
    expect(errore.message).not.toContain('chiave-segreta');
  });

  it('interrompe la richiesta oltre il timeout e la ritenta', async () => {
    let chiamate = 0;
    const lento = (async (_u: unknown, init?: RequestInit) => {
      chiamate++;
      if (chiamate === 1) {
        return await new Promise<Response>((_, rifiuta) => {
          init?.signal?.addEventListener('abort', () => rifiuta(new DOMException('timeout', 'AbortError')));
        });
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: 7 }));
    }) as typeof fetch;
    const t = new TrasportoJsonRpc({ url: 'https://nodo.test', fetch: lento, timeoutMs: 10, attendi: senzaAttesa });
    await expect(t.chiama('x', [])).resolves.toBe(7);
    expect(chiamate).toBe(2);
  });
});

describe('Limitatore', () => {
  it('non supera il numero massimo di operazioni contemporanee', async () => {
    const l = new Limitatore(2);
    let attive = 0;
    let massimo = 0;
    const lavoro = () => l.esegui(async () => {
      attive++;
      massimo = Math.max(massimo, attive);
      await new Promise((r) => setTimeout(r, 5));
      attive--;
      return attive;
    });
    await Promise.all([lavoro(), lavoro(), lavoro(), lavoro(), lavoro()]);
    expect(massimo).toBe(2);
  });

  it('libera il posto anche quando l\'operazione fallisce', async () => {
    const l = new Limitatore(1);
    await expect(l.esegui(async () => { throw new Error('x'); })).rejects.toThrow('x');
    await expect(l.esegui(async () => 5)).resolves.toBe(5);
  });
});
