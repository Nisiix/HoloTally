import { describe, expect, it } from 'vitest';
import { percorsoBase, risolviNellAmbito } from './percorso-base.ts';

describe('percorsoBase', () => {
  it('usa la radice se BASE_PATH manca o è vuoto', () => {
    expect(percorsoBase(undefined)).toBe('/');
    expect(percorsoBase('')).toBe('/');
    expect(percorsoBase(' / ')).toBe('/');
  });

  it('aggiunge le barre mancanti', () => {
    expect(percorsoBase('HoloTally')).toBe('/HoloTally/');
    expect(percorsoBase('/HoloTally')).toBe('/HoloTally/');
    expect(percorsoBase('/HoloTally/')).toBe('/HoloTally/');
    expect(percorsoBase('//a/b//')).toBe('/a/b/');
  });
});

describe('risolviNellAmbito', () => {
  const ambito = 'https://nisiix.github.io/HoloTally/';

  it('mette i percorsi dell\'app sotto la radice pubblicata', () => {
    expect(risolviNellAmbito('/app/limiti', ambito, '/app')).toBe('https://nisiix.github.io/HoloTally/app/limiti');
    expect(risolviNellAmbito('app/limiti?x=1', ambito, '/app')).toBe('https://nisiix.github.io/HoloTally/app/limiti?x=1');
  });

  it('usa il ripiego se il percorso manca', () => {
    expect(risolviNellAmbito(undefined, ambito, '/app')).toBe('https://nisiix.github.io/HoloTally/app');
  });

  it('funziona anche alla radice del dominio', () => {
    expect(risolviNellAmbito('/app/limiti', 'https://holotally.app/', '/app')).toBe('https://holotally.app/app/limiti');
  });

  it('rifiuta altri siti e percorsi fuori ambito', () => {
    expect(risolviNellAmbito('https://esempio.com/x', ambito, '/app')).toBe('https://nisiix.github.io/HoloTally/app');
    // Le barre iniziali sono tolte: resta un percorso interno, non un altro sito.
    expect(risolviNellAmbito('//esempio.com/x', ambito, '/app')).toBe('https://nisiix.github.io/HoloTally/esempio.com/x');
    expect(risolviNellAmbito('../altro', ambito, '/app')).toBe('https://nisiix.github.io/HoloTally/app');
  });
});
