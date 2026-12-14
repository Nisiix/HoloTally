import { describe, expect, it } from 'vitest';
import { ClientSolana } from '../src/rpc/solana.ts';
import { ClientEvm } from '../src/rpc/evm.ts';
import { argomentoIndirizzo, codificaUint256, selettore } from '../src/rpc/abi.ts';
import { fintoNodo, senzaAttesa } from './aiuti.ts';

const firme = (da: number, a: number) =>
  Array.from({ length: a - da }, (_, i) => ({ signature: `s${da + i}`, slot: 1000 - (da + i), err: null, blockTime: 1_700_000_000 }));

describe('ClientSolana', () => {
  it('pagina getSignaturesForAddress con before fino alla fine', async () => {
    // 2500 firme dalla più recente (s0) alla più vecchia (s2499).
    const tutte = firme(0, 2500);
    const nodo = fintoNodo((metodo, p) => {
      expect(metodo).toBe('getSignaturesForAddress');
      const { before, limit } = p[1] as { before?: string; limit: number };
      const inizio = before ? tutte.findIndex((f) => f.signature === before) + 1 : 0;
      return tutte.slice(inizio, inizio + limit);
    });
    const c = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const r = await c.firme('Indirizzo', {});
    expect(r.firme).toHaveLength(2500);
    expect(r.completo).toBe(true);
    expect(nodo.richieste).toHaveLength(3);
  });

  it('si ferma a until e rispetta il massimo di pagine', async () => {
    const tutte = firme(0, 5000);
    const nodo = fintoNodo((_m, p) => {
      const { before, until, limit } = p[1] as { before?: string; until?: string; limit: number };
      let lista = tutte;
      if (until) lista = lista.slice(0, lista.findIndex((f) => f.signature === until));
      const inizio = before ? lista.findIndex((f) => f.signature === before) + 1 : 0;
      return lista.slice(inizio, inizio + limit);
    });
    const c = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const nuove = await c.firme('X', { until: 's10' });
    expect(nuove.firme.map((f) => f.signature)).toEqual(firme(0, 10).map((f) => f.signature));
    const limitate = await c.firme('X', { massimoPagine: 2 });
    expect(limitate.firme).toHaveLength(2000);
    expect(limitate.completo).toBe(false);
  });

  it('chiede le transazioni in jsonParsed con versione 0 e commitment finalized', async () => {
    const nodo = fintoNodo(() => ({ slot: 1 }));
    const c = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await c.transazione('firma');
    expect(nodo.richieste[0]!.metodo).toBe('getTransaction');
    expect(nodo.richieste[0]!.parametri).toEqual([
      'firma', { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'finalized' },
    ]);
  });

  it('elenca i conti token di un proprietario per un mint', async () => {
    const nodo = fintoNodo(() => ({ value: [{ pubkey: 'Conto1' }, { pubkey: 'Conto2' }] }));
    const c = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(c.contiToken('Proprietario', 'Mint')).resolves.toEqual(['Conto1', 'Conto2']);
  });

  it('legge un asset con il metodo DAS getAsset', async () => {
    const nodo = fintoNodo((m, p) => ({ metodo: m, p }));
    const c = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await c.asset('Mint');
    expect(nodo.richieste[0]!.metodo).toBe('getAsset');
    expect(nodo.richieste[0]!.parametri).toEqual({ id: 'Mint' });
  });
});

describe('ClientEvm', () => {
  it('legge il numero di blocco', async () => {
    const nodo = fintoNodo(() => '0x1f4');
    const c = new ClientEvm({ url: 'https://evm.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(c.numeroBlocco()).resolves.toBe(500);
  });

  it('legge i log a blocchi e dimezza la finestra quando il nodo la rifiuta', async () => {
    const finestre: Array<[number, number]> = [];
    const nodo = fintoNodo((_m, p) => {
      const f = p[0] as { fromBlock: string; toBlock: string };
      const da = Number(f.fromBlock);
      const a = Number(f.toBlock);
      if (a - da + 1 > 250) throw { rpcErrore: { code: -32600, message: 'eth_getLogs is limited to a 250 block range' } };
      finestre.push([da, a]);
      return [{ blockNumber: f.fromBlock, logIndex: '0x0', transactionHash: `0x${da}` }];
    });
    const c = new ClientEvm({ url: 'https://evm.test', fetch: nodo.fetch, attendi: senzaAttesa, passoLog: 1000 });
    const log = await c.log({ indirizzi: ['0x1111111111111111111111111111111111111111'], topics: [] }, 0, 999);
    expect(finestre[0]).toEqual([0, 249]);
    expect(finestre.at(-1)![1]).toBe(999);
    // Nessun buco e nessuna sovrapposizione tra le finestre.
    for (let i = 1; i < finestre.length; i++) expect(finestre[i]![0]).toBe(finestre[i - 1]![1] + 1);
    expect(log.length).toBe(finestre.length);
  });

  it('propaga gli errori che non riguardano la dimensione della finestra', async () => {
    const nodo = fintoNodo(() => { throw { rpcErrore: { code: -32000, message: 'invalid params' } }; });
    const c = new ClientEvm({ url: 'https://evm.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(c.log({ indirizzi: [], topics: [] }, 0, 10)).rejects.toThrow('invalid params');
  });

  it('chiama tokenURI e le funzioni list*RoleMembers con eth_call', async () => {
    const a = '0x1111111111111111111111111111111111111111';
    const nodo = fintoNodo((_m, p) => {
      const { data } = p[0] as { data: string };
      if (data.startsWith(selettore('tokenURI(uint256)'))) {
        expect(data.slice(10)).toBe(codificaUint256(7n));
        const testo = Buffer.from('https://meta.test/7').toString('hex').padEnd(64, '0');
        return '0x' + codificaUint256(32n) + codificaUint256(19n) + testo;
      }
      expect(data).toBe(selettore('listMinterRoleMembers()'));
      return '0x' + codificaUint256(32n) + codificaUint256(1n) + argomentoIndirizzo(a);
    });
    const c = new ClientEvm({ url: 'https://evm.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(c.tokenUri('0x2222222222222222222222222222222222222222', 7n)).resolves.toBe('https://meta.test/7');
    await expect(c.membriRuolo('0x2222222222222222222222222222222222222222', 'listMinterRoleMembers')).resolves.toEqual([a]);
  });

  it('ricava la data del blocco e la tiene in memoria', async () => {
    const nodo = fintoNodo(() => ({ timestamp: '0x6553f100' }));
    const c = new ClientEvm({ url: 'https://evm.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(c.dataBlocco(10)).resolves.toBe(new Date(0x6553f100 * 1000).toISOString());
    await c.dataBlocco(10);
    expect(nodo.richieste).toHaveLength(1);
  });
});
