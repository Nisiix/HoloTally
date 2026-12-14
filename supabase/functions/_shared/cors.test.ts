import { describe, expect, it } from 'vitest';
import { intestazioniCors } from './cors.ts';

const cfg = { appUrl: 'https://holotally.app/percorso', sviluppo: false };

describe('CORS', () => {
  it("riflette l'origine dell'app", () => {
    const h = intestazioniCors('https://holotally.app', cfg);
    expect(h['Access-Control-Allow-Origin']).toBe('https://holotally.app');
    expect(h['Vary']).toBe('Origin');
    expect(h['Access-Control-Allow-Headers']).toContain('authorization');
    expect(h['Access-Control-Allow-Methods']).toContain('POST');
  });
  it("con un'origine sconosciuta indica solo quella dell'app", () => {
    expect(intestazioniCors('https://altro.example', cfg)['Access-Control-Allow-Origin']).toBe('https://holotally.app');
    expect(intestazioniCors(null, cfg)['Access-Control-Allow-Origin']).toBe('https://holotally.app');
  });
  it('accetta localhost solo in sviluppo', () => {
    expect(intestazioniCors('http://localhost:5173', cfg)['Access-Control-Allow-Origin']).toBe('https://holotally.app');
    const dev = { ...cfg, sviluppo: true };
    expect(intestazioniCors('http://localhost:5173', dev)['Access-Control-Allow-Origin']).toBe('http://localhost:5173');
    expect(intestazioniCors('http://127.0.0.1:8100', dev)['Access-Control-Allow-Origin']).toBe('http://127.0.0.1:8100');
    expect(intestazioniCors('http://localhost.evil.example', dev)['Access-Control-Allow-Origin']).toBe('https://holotally.app');
  });
  it('senza APP_URL valido non autorizza nessuna origine', () => {
    expect(intestazioniCors('https://holotally.app', { appUrl: '', sviluppo: false })).not.toHaveProperty('Access-Control-Allow-Origin');
  });
});
