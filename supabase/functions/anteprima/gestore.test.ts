import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma, Movimento } from '@holotally/core';
import { creaGestoreAnteprima, type LeggiAnteprima } from './gestore.ts';
import { BASE, contatoreInMemoria, leggi, richiesta } from '../_shared/per-i-test.ts';

const SOL = 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3';
const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const REGISTRO: IndirizzoPiattaforma[] = [
  { piattaforma: 'collector_crypt', chain: 'solana', indirizzo: 'X', ruolo: 'raccolta', validoDa: null, validoA: null, fonte: 'prova' },
];
const MOV: Movimento = {
  chain: 'solana', tx: 't', indiceEvento: 0, data: '2026-12-01T00:00:00Z', wallet: SOL, piattaforma: 'collector_crypt',
  tipo: 'acquisto_pack', importoMicro: 1_000_000, token: 'USDC', stimato: false,
};

function prepara(o: { rpc?: Record<string, string>; sale?: string; leggi?: LeggiAnteprima } = {}) {
  const chiamate: { indirizzo: string; opzioni: Parameters<LeggiAnteprima>[1] }[] = [];
  const contatore = contatoreInMemoria();
  const gestore = creaGestoreAnteprima({
    ...BASE,
    contatore,
    sale: 'sale' in o ? o.sale : 'sale-segreto',
    rpc: o.rpc ?? { solana: 'https://rpc.solana.example', polygon: 'https://rpc.polygon.example' },
    fetch: async () => new Response('{}'),
    leggiRegistro: async () => REGISTRO,
    leggiAnteprima: o.leggi ?? (async (indirizzo, opzioni) => {
      chiamate.push({ indirizzo, opzioni });
      return { movimenti: [MOV], parziale: false, chainLette: ['solana'] };
    }),
    ora: () => new Date('2026-12-14T10:00:00Z'),
  });
  return { gestore, chiamate, contatore };
}
const invia = (g: (r: Request) => Promise<Response>, corpo: unknown, ip = '1.2.3.4') =>
  g(richiesta('POST', corpo, { intestazioni: { 'cf-connecting-ip': ip } })).then(leggi);

describe('POST anteprima', () => {
  it('legge i movimenti di un indirizzo senza accesso, con il registro e gli RPC', async () => {
    const { gestore, chiamate } = prepara();
    const { stato, corpo } = await invia(gestore, { indirizzo: SOL });
    expect(stato).toBe(200);
    expect(corpo).toEqual({ movimenti: [MOV], parziale: false, chainLette: ['solana'] });
    expect(chiamate[0]!.indirizzo).toBe(SOL);
    expect(chiamate[0]!.opzioni.registro).toBe(REGISTRO);
    expect(chiamate[0]!.opzioni.rpc).toEqual({ solana: 'https://rpc.solana.example', polygon: 'https://rpc.polygon.example' });
    expect(chiamate[0]!.opzioni.ora).toEqual(new Date('2026-12-14T10:00:00Z'));
    expect(typeof chiamate[0]!.opzioni.fetch).toBe('function');
  });
  it('normalizza gli indirizzi EVM', async () => {
    const { gestore, chiamate } = prepara();
    await invia(gestore, { indirizzo: EVM });
    expect(chiamate[0]!.indirizzo).toBe(EVM.toLowerCase());
  });
  it('al massimo 5 richieste all\'ora per IP', async () => {
    const { gestore } = prepara();
    for (let i = 0; i < 5; i++) expect((await invia(gestore, { indirizzo: SOL })).stato).toBe(200);
    const sesta = await invia(gestore, { indirizzo: SOL });
    expect(sesta.stato).toBe(429);
    expect(sesta.corpo.errore.codice).toBe('troppe_richieste');
    expect((await invia(gestore, { indirizzo: SOL }, '5.6.7.8')).stato).toBe(200);
  });
  it('indirizzo non valido: input_non_valido', async () => {
    const { gestore, chiamate } = prepara();
    expect((await invia(gestore, { indirizzo: 'nope' })).corpo.errore.codice).toBe('input_non_valido');
    expect(chiamate).toHaveLength(0);
  });
  it('senza sale o senza RPC per la famiglia: servizio_non_configurato', async () => {
    expect((await invia(prepara({ sale: undefined }).gestore, { indirizzo: SOL })).corpo.errore.codice).toBe('servizio_non_configurato');
    expect((await invia(prepara({ rpc: { polygon: 'x' } }).gestore, { indirizzo: SOL })).corpo.errore.codice).toBe('servizio_non_configurato');
    expect((await invia(prepara({ rpc: { solana: 'x' } }).gestore, { indirizzo: EVM })).corpo.errore.codice).toBe('servizio_non_configurato');
    expect((await invia(prepara({ rpc: { base: 'x' } }).gestore, { indirizzo: EVM })).stato).toBe(200);
  });
  it('un errore della lettura on-chain diventa errore_interno senza dettagli', async () => {
    const { gestore } = prepara({ leggi: async () => { throw new Error(`RPC giù per ${SOL}`); } });
    const r = await invia(gestore, { indirizzo: SOL });
    expect(r.stato).toBe(500);
    expect(r.corpo).toEqual({ errore: { codice: 'errore_interno' } });
  });
});
