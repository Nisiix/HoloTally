import { describe, expect, it } from 'vitest';
import { urlApp } from './url-app.ts';

describe('urlApp', () => {
  it('unisce APP_URL e percorso senza doppie barre', () => {
    expect(urlApp('https://holotally.app/', '/limiti')).toBe('https://holotally.app/limiti');
    expect(urlApp('https://esempio.it/app/', '/abbonamento?x=1')).toBe('https://esempio.it/app/abbonamento?x=1');
  });
  it('senza APP_URL valido: servizio_non_configurato', () => {
    expect(() => urlApp(undefined, '/x')).toThrow(expect.objectContaining({ codice: 'servizio_non_configurato' }));
    expect(() => urlApp('non un url', '/x')).toThrow(expect.objectContaining({ codice: 'servizio_non_configurato' }));
  });
});
