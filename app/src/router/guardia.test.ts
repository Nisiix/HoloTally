import { describe, expect, it } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import { decidiAccesso, destinazioneSicura } from './guardia.ts';
import { creaRouter } from './index.ts';
import { impostaSessionePerTest } from '../composables/useSessione.ts';

function rotta(fullPath: string, meta: Record<string, unknown> = {}, query: Record<string, string> = {}) {
  return { fullPath, meta, query } as Parameters<typeof decidiAccesso>[0];
}

describe('guardia di autenticazione', () => {
  it('manda ad Accedi chi apre un\'area riservata senza sessione, ricordando la pagina', () => {
    expect(decidiAccesso(rotta('/app/wallet', { richiedeAccesso: true }), { autenticato: false })).toEqual({
      path: '/accedi',
      query: { dopo: '/app/wallet' },
    });
  });

  it('lascia passare chi ha la sessione', () => {
    expect(decidiAccesso(rotta('/app', { richiedeAccesso: true }), { autenticato: true })).toBe(true);
  });

  it('le pagine pubbliche sono sempre aperte', () => {
    expect(decidiAccesso(rotta('/guida'), { autenticato: false })).toBe(true);
  });

  it('chi è già dentro non rivede Accedi', () => {
    expect(decidiAccesso(rotta('/accedi', { soloOspiti: true }, { dopo: '/app/limiti' }), { autenticato: true })).toBe('/app/limiti');
  });

  it('accetta solo destinazioni interne all\'area riservata', () => {
    expect(destinazioneSicura('/app/carte')).toBe('/app/carte');
    expect(destinazioneSicura('https://esempio.test')).toBe('/app');
    expect(destinazioneSicura('//esempio.test/app')).toBe('/app');
    expect(destinazioneSicura('/guida')).toBe('/app');
    expect(destinazioneSicura(undefined)).toBe('/app');
  });

  it('il router applica la guardia', async () => {
    impostaSessionePerTest(null);
    const router = creaRouter(createMemoryHistory());
    await router.push('/app/limiti');
    expect(router.currentRoute.value.path).toBe('/accedi');
    expect(router.currentRoute.value.query.dopo).toBe('/app/limiti');

    impostaSessionePerTest({ idUtente: 'utente-1', email: 'anna@example.com' });
    await router.push('/app/limiti');
    expect(router.currentRoute.value.path).toBe('/app/limiti');
    impostaSessionePerTest(null);
  });
});
