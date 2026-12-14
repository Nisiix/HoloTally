import { describe, expect, it } from 'vitest';
import {
  calcolaRiepilogo,
  cambioDelGiorno,
  riepilogoMensile,
  riepilogoPerPiattaforma,
  spesaDal,
  type Movimento,
} from '../src/index.ts';

const cambi = new Map([
  ['2026-11-01', 0.9],
  ['2026-12-01', 0.95],
]);

function mov(p: Partial<Movimento>): Movimento {
  return {
    chain: 'solana', tx: 'tx', indiceEvento: 0, data: '2026-12-02T10:00:00Z', wallet: 'W',
    piattaforma: 'collector_crypt', tipo: 'acquisto_pack', importoMicro: 100_000_000, token: 'USDC', stimato: false,
    ...p,
  };
}

describe('cambio del giorno', () => {
  it('usa il giorno esatto o l\'ultimo precedente disponibile', () => {
    expect(cambioDelGiorno(cambi, '2026-12-01T23:00:00Z')).toBe(0.95);
    expect(cambioDelGiorno(cambi, '2026-11-20T00:00:00Z')).toBe(0.9);
    expect(cambioDelGiorno(cambi, '2026-01-01T00:00:00Z')).toBe(0.9);
  });
  it('segnala una tabella vuota', () => {
    expect(() => cambioDelGiorno(new Map(), '2026-01-01T00:00:00Z')).toThrow(RangeError);
  });
});

describe('riepilogo', () => {
  const movimenti = [
    mov({ importoMicro: 100_000_000 }), // 95 €
    mov({ tipo: 'buyback', importoMicro: 40_000_000 }), // 38 €
    mov({ importoMicro: 50_000_000, stimato: true, piattaforma: 'courtyard', chain: 'polygon' }), // 47,50 €
    mov({ tipo: 'trasferimento_in', importoMicro: 0 }),
    mov({ data: '2026-11-15T10:00:00Z', importoMicro: 10_000_000 }), // 9 €
  ];

  it('calcola speso, rientrato, netto e quota stimata', () => {
    const r = calcolaRiepilogo(movimenti, cambi, 20);
    expect(r.spesoEur).toBe(151.5);
    expect(r.rientratoEur).toBe(38);
    expect(r.valoreCarteEur).toBe(20);
    expect(r.nettoEur).toBe(-93.5);
    expect(r.spesoStimatoEur).toBe(47.5);
    expect(r.quotaStimata).toBeCloseTo(47.5 / 151.5);
    expect(r.acquisti).toBe(3);
  });
  it('restituisce zeri senza movimenti', () => {
    const r = calcolaRiepilogo([], cambi, 0);
    expect(r).toMatchObject({ spesoEur: 0, rientratoEur: 0, nettoEur: 0, quotaStimata: 0 });
  });
  it('raggruppa per mese dal più recente', () => {
    const mesi = riepilogoMensile(movimenti, cambi);
    expect(mesi.map((m) => m.mese)).toEqual(['2026-12', '2026-11']);
    expect(mesi[1]!.spesoEur).toBe(9);
  });
  it('usa il mese locale di Roma, non quello UTC', () => {
    const mesi = riepilogoMensile([mov({ data: '2026-11-30T23:30:00Z' })], cambi);
    expect(mesi[0]!.mese).toBe('2026-12');
  });
  it('raggruppa per piattaforma', () => {
    const p = riepilogoPerPiattaforma(movimenti, cambi);
    expect(p.get('courtyard')!.spesoEur).toBe(47.5);
    expect(p.get('collector_crypt')!.rientratoEur).toBe(38);
  });
  it('calcola la spesa da un istante, anche per piattaforma', () => {
    expect(spesaDal(movimenti, cambi, new Date('2026-12-01T00:00:00Z'))).toBe(142.5);
    expect(spesaDal(movimenti, cambi, new Date('2026-12-01T00:00:00Z'), 'courtyard')).toBe(47.5);
  });
});
