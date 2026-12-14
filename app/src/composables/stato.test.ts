import { describe, expect, it, beforeEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { useTema, azzeraTemaPerTest, CHIAVE_TEMA } from './useTema.ts';
import { useRisorsa } from './useRisorsa.ts';
import { linguaIniziale } from '../i18n/index.ts';
import { ErroreServizio } from '../servizi/errori.ts';
import { leggiConfigurazione } from '../config.ts';

describe('tema', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    azzeraTemaPerTest();
  });

  it('senza scelta segue il sistema (nessun data-theme)', () => {
    const tema = useTema();
    expect(tema.scelta.value).toBe('sistema');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('il pulsante imposta data-theme e salva la scelta', () => {
    const tema = useTema();
    tema.alterna();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(CHIAVE_TEMA)).toBe('dark');
    tema.alterna();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    tema.imposta('sistema');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(CHIAVE_TEMA)).toBeNull();
  });

  it('riprende la scelta salvata', () => {
    localStorage.setItem(CHIAVE_TEMA, 'dark');
    expect(useTema().scuro.value).toBe(true);
  });
});

describe('lingua iniziale', () => {
  it('scelta salvata, poi lingua del browser, poi italiano', () => {
    expect(linguaIniziale('en', ['it-IT'])).toBe('en');
    expect(linguaIniziale(null, ['en-US', 'it'])).toBe('en');
    expect(linguaIniziale(null, ['fr-FR', 'it-IT'])).toBe('it');
    expect(linguaIniziale('xx', ['de'])).toBe('it');
  });
});

describe('configurazione', () => {
  it('senza variabili l\'app parte comunque', () => {
    const c = leggiConfigurazione({});
    expect(c.vapidPubblica).toBeNull();
    expect(c.urlSito).toMatch(/^http/);
  });

  it('senza VITE_SITE_URL usa la sottocartella di pubblicazione', () => {
    expect(leggiConfigurazione({ BASE_URL: '/HoloTally/' }).urlSito).toMatch(/^http.*\/HoloTally$/);
  });

  it('toglie la barra finale dall\'URL del sito', () => {
    expect(leggiConfigurazione({ VITE_SITE_URL: 'https://holotally.app/' }).urlSito).toBe('https://holotally.app');
  });
});

describe('useRisorsa: i quattro stati', () => {
  it('caricamento, poi pronto o vuoto', async () => {
    const r = useRisorsa(async () => [] as number[], { vuoto: (d) => d.length === 0 });
    expect(r.stato.value).toBe('caricamento');
    await flushPromises();
    expect(r.stato.value).toBe('vuoto');
    const p = useRisorsa(async () => [1]);
    await flushPromises();
    expect(p.stato.value).toBe('pronto');
    expect(p.dati.value).toEqual([1]);
  });

  it('errore con codice e Riprova', async () => {
    let tentativi = 0;
    const r = useRisorsa(async () => {
      tentativi += 1;
      if (tentativi === 1) throw new ErroreServizio('rete');
      return 'ok';
    });
    await flushPromises();
    expect(r.stato.value).toBe('errore');
    expect(r.errore.value).toBe('rete');
    await r.ricarica();
    expect(r.stato.value).toBe('pronto');
  });

  it('il servizio non configurato sul Worker (503) è un errore con Riprova', async () => {
    const r = useRisorsa(async () => {
      throw new ErroreServizio('servizio_non_configurato');
    });
    await flushPromises();
    expect(r.stato.value).toBe('errore');
    expect(r.errore.value).toBe('servizio_non_configurato');
  });
});
