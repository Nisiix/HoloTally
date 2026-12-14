import { describe, expect, it } from 'vitest';
import { abbreviaIndirizzo, formattaEuro, formattaEuroConSegno, formattaUsdc } from '../src/index.ts';

describe('formato degli importi', () => {
  it('usa virgola decimale, spazio e simbolo dopo', () => {
    expect(formattaEuro(420)).toBe('420,00 €');
    expect(formattaEuro(1234.5)).toBe('1.234,50 €');
  });
  it('usa il meno tipografico per i negativi', () => {
    expect(formattaEuro(-43.5)).toBe('−43,50 €');
  });
  it('scrive sempre il segno del risultato netto, tranne per lo zero', () => {
    expect(formattaEuroConSegno(12)).toBe('+12,00 €');
    expect(formattaEuroConSegno(-12)).toBe('−12,00 €');
    expect(formattaEuroConSegno(0)).toBe('0,00 €');
    expect(formattaEuroConSegno(-0.001)).toBe('0,00 €');
  });
  it('formatta in inglese', () => {
    expect(formattaEuro(420, 'en')).toBe('€420.00');
  });
  it('formatta USDC e abbrevia gli indirizzi', () => {
    expect(formattaUsdc(25_500_000)).toBe('25,50 USDC');
    expect(abbreviaIndirizzo('GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3')).toBe('GachaN…VxJq3');
    expect(abbreviaIndirizzo('corto')).toBe('corto');
  });
});
