import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { leggiAnteprima } from '../src/anteprima.ts';
import type { LogEvm } from '../src/rpc/tipi-evm.ts';
import { fintoNodo, leggiFixture, logCorrispondenti, nodoSolana } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const registro = leggiFixture<IndirizzoPiattaforma[]>('registro.json');

function nodoPolygon(testa = 65_001_000) {
  const log = leggiFixture<LogEvm[]>('evm/courtyard-polygon.json');
  return fintoNodo((metodo, p) => {
    if (metodo === 'eth_blockNumber') return `0x${testa.toString(16)}`;
    if (metodo === 'eth_getLogs') return logCorrispondenti(log, p[0]);
    throw new Error(metodo);
  });
}

describe('leggiAnteprima', () => {
  it('Solana: legge un numero limitato di firme, applica la regola del buyback e non scrive nulla', async () => {
    const nodo = nodoSolana();
    const r = await leggiAnteprima(A.utenteSol!, { rpc: { solana: 'https://sol.test' }, registro, fetch: nodo.fetch, limiteFirme: 100 });
    expect(r.chainLette).toEqual(['solana']);
    expect(r.parziale).toBe(false);
    // Buyback Phygitals e Collector Crypt tenuti: nello stesso lotto ci sono acquisti sulle stesse piattaforme.
    expect(r.movimenti.map((m) => m.tipo).sort()).toEqual(['acquisto_pack', 'acquisto_pack', 'buyback', 'buyback', 'trasferimento_in']);
    expect(r.movimenti.every((m) => !('condizione' in m))).toBe(true);
    // Dal più recente al più vecchio.
    expect(r.movimenti[0]!.data >= r.movimenti.at(-1)!.data).toBe(true);
    expect(nodo.richieste.some((x) => x.metodo === 'getSignaturesForAddress' && (x.parametri as any[])[1].limit === 100)).toBe(true);
  });

  it('Solana: segnala la lettura parziale oltre il limite di firme', async () => {
    const r = await leggiAnteprima(A.utenteSol!, { rpc: { solana: 'https://sol.test' }, registro, fetch: nodoSolana().fetch, limiteFirme: 2 });
    expect(r.parziale).toBe(true);
  });

  it('EVM: legge Polygon e Base se configurati, saltando le chain senza URL', async () => {
    const nodo = nodoPolygon();
    const r = await leggiAnteprima(A.utenteEvm!.toUpperCase().replace('0X', '0x'), { rpc: { polygon: 'https://polygon.test' }, registro, fetch: nodo.fetch, ora: new Date('2026-12-14T00:00:00Z') });
    expect(r.chainLette).toEqual(['polygon']);
    expect(r.parziale).toBe(true);
    expect(r.movimenti.filter((m) => m.piattaforma === 'courtyard')).toHaveLength(6);
    const finestra = nodo.richieste.find((x) => x.metodo === 'eth_getLogs')!.parametri as Array<{ fromBlock: string }>;
    // ~90 giorni di blocchi da 2 secondi prima della testa.
    expect(Number(finestra[0]!.fromBlock)).toBe(65_001_000 - (90 * 86_400) / 2);
  });

  it('una chain che non risponde non blocca le altre ed è segnalata', async () => {
    const guasto = fintoNodo(() => { throw { http: 400 }; });
    const r = await leggiAnteprima(A.utenteEvm!, {
      rpc: { polygon: 'https://polygon.test', base: 'https://base.test' }, registro,
      fetch: (async (u: string | URL | Request, i?: RequestInit) =>
        String(u).includes('polygon') ? nodoPolygon().fetch(u, i) : guasto.fetch(u, i)) as typeof fetch,
    });
    expect(r.chainLette).toEqual(['polygon']);
    expect(r.chainConErrori).toEqual(['base']);
    expect(r.parziale).toBe(true);
  });

  it('rifiuta un indirizzo non valido', async () => {
    await expect(leggiAnteprima('ciao', { rpc: {}, registro })).rejects.toThrow(RangeError);
  });
});
