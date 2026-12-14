import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { Registro } from '../src/registro.ts';
import { ClientSolana } from '../src/rpc/solana.ts';
import { ClientEvm } from '../src/rpc/evm.ts';
import { leggiSolana } from '../src/lettura/solana.ts';
import { leggiEvm } from '../src/lettura/evm.ts';
import { codificaCursoreSolana, leggiCursoreEvm, leggiCursoreSolana } from '../src/lettura/cursori.ts';
import type { LogEvm } from '../src/rpc/tipi-evm.ts';
import { fintoNodo, leggiFixture, nodoSolana, senzaAttesa } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const registro = () => new Registro(leggiFixture<IndirizzoPiattaforma[]>('registro.json'));

describe('cursori', () => {
  it('codifica e rilegge il cursore Solana; un cursore illeggibile riparte da zero', () => {
    const c = { conti: { X: { recente: 'a', storicoDa: 'b', completo: false } } };
    expect(leggiCursoreSolana(codificaCursoreSolana(c))).toEqual(c);
    expect(leggiCursoreSolana('{rotto')).toBeNull();
    expect(leggiCursoreSolana(null)).toBeNull();
    expect(leggiCursoreEvm('123')).toBe(123);
    expect(leggiCursoreEvm('x')).toBeNull();
  });
});

describe('lettura Solana', () => {
  it('primo caricamento: legge wallet e conto USDC, salta le fallite, non rilegge le firme doppie', async () => {
    const nodo = nodoSolana();
    const client = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const r = await leggiSolana({ client, wallet: A.utenteSol!, registro: registro(), cursore: null });
    expect(r.storicoCompleto).toBe(true);
    expect(r.transazioni).toBe(6);
    expect(nodo.richieste.filter((x) => x.metodo === 'getTransaction')).toHaveLength(6);
    expect(r.movimenti.map((m) => `${m.piattaforma}:${m.tipo}`).sort()).toEqual([
      'collector_crypt:acquisto_pack', 'collector_crypt:buyback', 'collector_crypt:trasferimento_in',
      'phygitals:acquisto_pack', 'phygitals:buyback',
    ]);
  });

  it('lettura incrementale: riparte dall\'ultima firma e non rilegge nulla se non ci sono novità', async () => {
    const nodo = nodoSolana();
    const client = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const primo = await leggiSolana({ client, wallet: A.utenteSol!, registro: registro(), cursore: null });
    const secondo = await leggiSolana({ client, wallet: A.utenteSol!, registro: registro(), cursore: primo.cursore });
    expect(secondo.transazioni).toBe(0);
    expect(secondo.movimenti).toEqual([]);
    expect(secondo.cursore).toEqual(primo.cursore);
  });

  it('storico lungo: si ferma al massimo di pagine e riprende da dove era arrivato', async () => {
    const nodo = nodoSolana();
    const client = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const parametri = { client, wallet: A.utenteSol!, registro: registro(), perPagina: 2, massimoPagineStorico: 1 };
    const primo = await leggiSolana({ ...parametri, cursore: null });
    expect(primo.storicoCompleto).toBe(false);
    let cursore = primo.cursore;
    const tutti = [...primo.movimenti];
    for (let i = 0; i < 5; i++) {
      const r = await leggiSolana({ ...parametri, cursore });
      tutti.push(...r.movimenti);
      cursore = r.cursore;
      if (r.storicoCompleto) break;
    }
    expect(Object.values(cursore.conti).every((c) => c.completo)).toBe(true);
    expect(new Set(tutti.map((m) => `${m.tx}|${m.indiceEvento}`)).size).toBe(5);
  });

  it('segnala la lettura parziale quando si legge solo un numero limitato di firme', async () => {
    const nodo = nodoSolana();
    const client = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const r = await leggiSolana({ client, wallet: A.utenteSol!, registro: registro(), cursore: null, perPagina: 2, massimoPagineStorico: 1 });
    expect(r.storicoCompleto).toBe(false);
  });

  it('una transazione non disponibile fa fallire la lettura (il cursore non avanza)', async () => {
    const nodo = nodoSolana({ [A.utenteSol!]: [{ signature: 'inesistente', slot: 1, err: null, blockTime: 1 }] });
    const client = new ClientSolana({ url: 'https://sol.test', fetch: nodo.fetch, attendi: senzaAttesa });
    await expect(leggiSolana({ client, wallet: A.utenteSol!, registro: registro(), cursore: null })).rejects.toThrow();
  });
});

describe('lettura EVM', () => {
  const tuttiLog = [...leggiFixture<LogEvm[]>('evm/cc-base.json'), ...leggiFixture<LogEvm[]>('evm/beezie-base.json')];
  const corrisponde = (l: LogEvm, f: { address: string[]; topics: Array<string | string[] | null>; fromBlock: string; toBlock: string }) =>
    f.address.includes(l.address) &&
    Number(l.blockNumber) >= Number(f.fromBlock) && Number(l.blockNumber) <= Number(f.toBlock) &&
    f.topics.every((t, i) => t === null || (Array.isArray(t) ? t.includes(l.topics[i]!) : t === l.topics[i]));

  it('applica i filtri di tutti i decodificatori della chain e risolve le date dei blocchi', async () => {
    const nodo = fintoNodo((metodo, p) => {
      if (metodo === 'eth_getLogs') {
        expect((p[0] as { address: string[] }).address.length).toBeGreaterThan(0);
        return tuttiLog.filter((l) => corrisponde(l, p[0]));
      }
      if (metodo === 'eth_getBlockByNumber') return { timestamp: `0x${(1_764_000_000).toString(16)}` };
      throw new Error(metodo);
    });
    const client = new ClientEvm({ url: 'https://base.test', fetch: nodo.fetch, attendi: senzaAttesa, passoLog: 10_000_000 });
    const r = await leggiEvm({ client, chain: 'base', wallet: A.utenteEvm!, registro: registro(), daBlocco: 40_000_000, aBlocco: 42_000_000 });
    expect(r.movimenti.map((m) => `${m.piattaforma}:${m.tipo}`)).toEqual([
      'collector_crypt:acquisto_pack', 'collector_crypt:acquisto_pack', 'collector_crypt:buyback', 'beezie:acquisto_pack',
    ]);
    expect(nodo.richieste.filter((x) => x.metodo === 'eth_getBlockByNumber')).toHaveLength(1);
  });

  it('non chiede nulla se l\'intervallo è vuoto', async () => {
    const nodo = fintoNodo(() => { throw new Error('nessuna chiamata attesa'); });
    const client = new ClientEvm({ url: 'https://base.test', fetch: nodo.fetch, attendi: senzaAttesa });
    const r = await leggiEvm({ client, chain: 'base', wallet: A.utenteEvm!, registro: registro(), daBlocco: 10, aBlocco: 9 });
    expect(r.movimenti).toEqual([]);
  });
});
