import { describe, expect, it } from 'vitest';
import { testiAvviso, type DatiAvviso } from './testi.ts';

const BASE_DATI: DatiAvviso = {
  lingua: 'it', periodo: 'mese', inizio: new Date('2026-11-30T23:00:00Z'), importoEur: 100, spesoEur: 112.4,
  piattaforma: null, urlLimiti: 'https://holotally.app/limiti', tag: 'limite-1',
};

describe('testi degli avvisi', () => {
  it('italiano, limite mensile: frase neutra con importo e mese', () => {
    const t = testiAvviso(BASE_DATI);
    expect(t.oggetto).toBe('Hai raggiunto il limite di spesa');
    expect(t.testo).toContain('Hai raggiunto il limite di 100,00 € che hai impostato per dicembre.');
    expect(t.testo).toContain('Spesa registrata nel periodo: 112,40 €.');
    expect(t.testo).toContain('https://holotally.app/limiti');
    expect(t.testo).toContain('800 558 822');
    expect(t.testo).toContain('Istituto Superiore di Sanità');
    expect(t.html).toContain('<html lang="it">');
    expect(t.html).toContain('800 558 822');
    expect(t.push).toEqual({
      titolo: 'Limite di spesa raggiunto',
      testo: 'Hai raggiunto il limite di 100,00 € che hai impostato per dicembre.',
      url: 'https://holotally.app/limiti',
      tag: 'limite-1',
    });
  });
  it('inglese, settimana e piattaforma', () => {
    const t = testiAvviso({ ...BASE_DATI, lingua: 'en', periodo: 'settimana', inizio: new Date('2026-12-13T23:00:00Z'), piattaforma: 'collector_crypt' });
    expect(t.oggetto).toBe('You have reached your spending limit');
    expect(t.testo).toContain('You have reached the €100.00 limit you set for the week starting 14 December on Collector Crypt.');
    expect(t.testo).toContain('800 558 822');
    expect(t.html).toContain('<html lang="en">');
  });
  it('italiano, giorno', () => {
    const t = testiAvviso({ ...BASE_DATI, periodo: 'giorno', inizio: new Date('2026-12-13T23:00:00Z'), piattaforma: 'courtyard' });
    expect(t.push.testo).toBe('Hai raggiunto il limite di 100,00 € che hai impostato per il 14 dicembre su Courtyard.');
  });
  it('nessun invito a giocare o a comprare', () => {
    for (const lingua of ['it', 'en'] as const) {
      const { testo, html } = testiAvviso({ ...BASE_DATI, lingua });
      for (const parola of ['vinci', 'occasione', 'conviene', 'apri un pack', 'compra', 'win', 'deal', 'buy', 'open a pack']) {
        expect(testo.toLowerCase()).not.toContain(parola);
        expect(html.toLowerCase()).not.toContain(parola);
      }
    }
  });
  it("l'HTML esegue l'escape dei valori inseriti", () => {
    const t = testiAvviso({ ...BASE_DATI, urlLimiti: 'https://holotally.app/limiti?a=1&b=<x>' });
    expect(t.html).toContain('a=1&amp;b=&lt;x&gt;');
    expect(t.html).not.toContain('<x>');
  });
});
