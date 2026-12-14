import { describe, expect, it } from 'vitest';
import { inizioPeriodo, mezzanotteLocale, valutaLimite, type Limite } from '../src/index.ts';

describe('periodi in Europe/Rome', () => {
  it('mezzanotte locale in inverno (UTC+1) e in estate (UTC+2)', () => {
    expect(mezzanotteLocale(2026, 12, 1).toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(mezzanotteLocale(2026, 7, 1).toISOString()).toBe('2026-06-30T22:00:00.000Z');
  });
  it('gestisce il giorno del cambio d\'ora', () => {
    expect(mezzanotteLocale(2026, 3, 29).toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(mezzanotteLocale(2026, 10, 25).toISOString()).toBe('2026-10-24T22:00:00.000Z');
  });
  it('calcola inizio di mese, settimana (lunedì) e giorno', () => {
    const ora = new Date('2026-12-17T15:00:00Z'); // giovedì
    expect(inizioPeriodo('mese', ora).toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(inizioPeriodo('settimana', ora).toISOString()).toBe('2026-12-13T23:00:00.000Z');
    expect(inizioPeriodo('giorno', ora).toISOString()).toBe('2026-12-16T23:00:00.000Z');
  });
  it('la settimana che inizia a cavallo di mese', () => {
    const domenica = new Date('2026-11-01T12:00:00Z');
    expect(inizioPeriodo('settimana', domenica).toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });
});

describe('valutazione dei limiti', () => {
  const base: Limite = { id: 'l', periodo: 'mese', piattaforma: null, importoEur: 100, canale: 'email', attivo: true, ultimoAvviso: null };
  const ora = new Date('2026-12-17T15:00:00Z');

  it('sotto la soglia: nessun avviso, restante corretto', () => {
    const s = valutaLimite(base, 80, ora);
    expect(s).toMatchObject({ superato: false, daAvvisare: false, restanteEur: 20, percentuale: 80 });
  });
  it('alla soglia: avvisa se non già avvisato nel periodo', () => {
    expect(valutaLimite(base, 100, ora).daAvvisare).toBe(true);
    expect(valutaLimite({ ...base, ultimoAvviso: '2026-12-05T00:00:00Z' }, 150, ora).daAvvisare).toBe(false);
    expect(valutaLimite({ ...base, ultimoAvviso: '2026-11-20T00:00:00Z' }, 150, ora).daAvvisare).toBe(true);
  });
  it('non avvisa per un limite disattivato', () => {
    expect(valutaLimite({ ...base, attivo: false }, 500, ora).daAvvisare).toBe(false);
  });
  it('limite zero: qualsiasi spesa lo supera', () => {
    expect(valutaLimite({ ...base, importoEur: 0 }, 0, ora).superato).toBe(false);
    expect(valutaLimite({ ...base, importoEur: 0 }, 1, ora).superato).toBe(true);
  });
});
