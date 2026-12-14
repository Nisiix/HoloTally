import { describe, expect, it } from 'vitest';
import { campoCsv, dataKoinly, esportaKoinlyCsv, esportaMovimentiCsv, type Movimento } from '../src/index.ts';

const m: Movimento = {
  chain: 'polygon', tx: '0xabc', indiceEvento: 1, data: '2026-12-02T10:05:00Z', wallet: '0xw',
  piattaforma: 'courtyard', tipo: 'acquisto_pack', importoMicro: 25_000_000, token: 'USDC', stimato: false, cartaRif: '123',
};

describe('CSV', () => {
  it('fa l\'escape di virgolette, virgole e formule', () => {
    expect(campoCsv('a,b')).toBe('"a,b"');
    expect(campoCsv('di "x"')).toBe('"di ""x"""');
    expect(campoCsv('=SOMMA(A1)')).toBe("'=SOMMA(A1)");
    expect(campoCsv(-5)).toBe('-5');
    expect(campoCsv(null)).toBe('');
  });
  it('esporta i movimenti con intestazione', () => {
    const csv = esportaMovimentiCsv([m]);
    expect(csv.split('\n')[0]).toBe('data,piattaforma,chain,tipo,importo_usdc,stimato,wallet,transazione');
    expect(csv).toContain('Courtyard,polygon,acquisto_pack,25.00,false');
  });
  it('esporta per Koinly: acquisto, buyback, esclusi gli stimati', () => {
    const csv = esportaKoinlyCsv([m, { ...m, tipo: 'buyback', tx: '0xdef' }, { ...m, stimato: true, tx: '0xstima' }, { ...m, tipo: 'trasferimento_in', tx: '0xt' }]);
    const righe = csv.trim().split('\n');
    expect(righe).toHaveLength(3);
    expect(righe[1]).toBe('2026-12-02 10:05 UTC,25.00,USDC,1,NFT:123,,,,,,Courtyard · acquisto_pack,0xabc');
    expect(righe[2]).toBe('2026-12-02 10:05 UTC,1,NFT:123,25.00,USDC,,,,,,Courtyard · buyback,0xdef');
    expect(csv).not.toContain('0xstima');
    expect(dataKoinly('2026-01-05T03:04:59Z')).toBe('2026-01-05 03:04 UTC');
  });
});
