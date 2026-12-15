import { describe, expect, it } from 'vitest';
import {
  costoAttesoFascia,
  costoRitiro,
  DistribuzioneNonValida,
  fasciaDelValore,
  pianoEffettivo,
  REGOLE_PIANO,
  risparmioAnnuale,
} from '../src/index.ts';

describe('piani', () => {
  const ora = new Date('2026-12-14T00:00:00Z');
  it('la tutela di base resta nel Free', () => {
    expect(REGOLE_PIANO.free.maxWallet).toBe(2);
    expect(REGOLE_PIANO.free.maxLimiti).toBeGreaterThanOrEqual(1);
    expect(REGOLE_PIANO.free.periodiLimite).toContain('mese');
  });
  it('tutti Free finché il Pro non è attivo', () => {
    expect(pianoEffettivo({ stato: 'active', scadenza: null, provaFino: null }, ora, false)).toBe('free');
  });
  it('Pro con abbonamento attivo, in prova o con prova gratuita in corso', () => {
    expect(pianoEffettivo({ stato: 'active', scadenza: '2027-01-01T00:00:00Z', provaFino: null }, ora, true)).toBe('pro');
    expect(pianoEffettivo({ stato: 'trialing', scadenza: null, provaFino: null }, ora, true)).toBe('pro');
    expect(pianoEffettivo({ stato: null, scadenza: null, provaFino: '2026-12-20T00:00:00Z' }, ora, true)).toBe('pro');
  });
  it('Free con abbonamento scaduto, annullato o prova finita', () => {
    expect(pianoEffettivo({ stato: 'active', scadenza: '2026-12-01T00:00:00Z', provaFino: null }, ora, true)).toBe('free');
    expect(pianoEffettivo({ stato: 'canceled', scadenza: null, provaFino: '2026-12-01T00:00:00Z' }, ora, true)).toBe('free');
    expect(pianoEffettivo(null, ora, true)).toBe('free');
  });
  it('account di test con il Pro forzato: Pro anche con il Pro spento e senza abbonamento', () => {
    expect(pianoEffettivo(null, ora, false, true)).toBe('pro');
    expect(pianoEffettivo({ stato: 'canceled', scadenza: null, provaFino: null }, ora, true, true)).toBe('pro');
    expect(pianoEffettivo(null, ora, false, false)).toBe('free');
  });
  it('risparmio annuale del 30%', () => {
    expect(risparmioAnnuale()).toBe(30);
  });
});

describe('costo atteso (F7)', () => {
  const pack = {
    prezzoUsd: 50,
    quotaBuyback: 0.85,
    fasce: [
      { minUsd: 0, maxUsd: 50, probabilita: 0.7, valoreMedioUsd: 30 },
      { minUsd: 50, maxUsd: 200, probabilita: 0.28 },
      { minUsd: 200, maxUsd: null, probabilita: 0.02 },
    ],
  };
  it('calcola aperture, costo lordo e netto del buyback', () => {
    const c = costoAttesoFascia(pack, 2)!;
    expect(c.aperturePreviste).toBe(50);
    expect(c.costoLordoUsd).toBe(2500);
    // Altre fasce: 0,7×30 + 0,28×125 = 56; rientro = 56 × 0,85 = 47,6 per apertura.
    expect(c.costoNettoBuybackUsd).toBe(120);
  });
  it('restituisce null per una fascia impossibile e segnala distribuzioni non valide', () => {
    expect(costoAttesoFascia({ ...pack, fasce: [{ minUsd: 0, maxUsd: null, probabilita: 1 }, { minUsd: 10, maxUsd: null, probabilita: 0 }] }, 1)).toBeNull();
    expect(() => costoAttesoFascia({ ...pack, fasce: [{ minUsd: 0, maxUsd: null, probabilita: 0.5 }] }, 0)).toThrow(DistribuzioneNonValida);
    expect(() => costoAttesoFascia(pack, 9)).toThrow(RangeError);
  });
  it('trova la fascia di un valore', () => {
    expect(fasciaDelValore(pack.fasce, 120)).toBe(1);
    expect(fasciaDelValore(pack.fasce, 5000)).toBe(2);
    expect(fasciaDelValore(pack.fasce, -1)).toBe(-1);
  });
});

describe('costo di ritiro in Italia (F4)', () => {
  const tariffa = { spedizioneEur: 20, commissioniEur: 5, sdoganamentoEur: 10, dazioQuota: 0, ivaQuota: 0.22, origineUe: false };
  it('somma spedizione, commissioni, sdoganamento e IVA all\'importazione', () => {
    const c = costoRitiro(100, tariffa);
    expect(c.ivaEur).toBe(26.4);
    expect(c.totaleEur).toBe(61.4);
  });
  it('include il dazio nella base IVA', () => {
    const c = costoRitiro(100, { ...tariffa, dazioQuota: 0.1 });
    expect(c.dazioEur).toBe(10);
    expect(c.ivaEur).toBe(28.6);
  });
  it('niente dazi né IVA all\'importazione da un paese UE', () => {
    expect(costoRitiro(100, { ...tariffa, origineUe: true }).totaleEur).toBe(25);
  });
  it('rifiuta valori negativi', () => {
    expect(() => costoRitiro(-1, tariffa)).toThrow(RangeError);
  });
});
