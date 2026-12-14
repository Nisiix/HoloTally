/**
 * Il Worker serve i file di app/dist con not_found_handling "single-page-application": per un
 * percorso senza file risponde con index.html, che è la landing pre-generata. Ogni rotta dell'app
 * senza HTML pre-generato deve quindi essere riscritta (stato 200) sulla shell /200 da public/_redirects.
 */
import { describe, expect, it } from 'vitest';
import type { RouteRecordRaw } from 'vue-router';
import { PAGINE_PRERENDER } from '../entry-server.ts';
import { rotte } from './index.ts';
import testoRedirects from '../../public/_redirects?raw';

interface Regola {
  origine: string;
  destinazione: string;
  stato: string | undefined;
}

const regole: Regola[] = testoRedirects
  .split('\n')
  .map((r) => r.trim())
  .filter((r) => r && !r.startsWith('#'))
  .map((r) => {
    const [origine = '', destinazione = '', stato] = r.split(/\s+/);
    return { origine, destinazione, stato };
  });

function corrisponde(regola: Regola, percorso: string): boolean {
  if (regola.origine.endsWith('/*')) return percorso.startsWith(regola.origine.slice(0, -1));
  return regola.origine === percorso;
}

/** Un percorso concreto per ogni rotta (i parametri diventano valori d'esempio); null per la pagina 404. */
function percorsiDi(voci: readonly RouteRecordRaw[], base = ''): string[] {
  return voci.flatMap((r) => {
    if (r.path.startsWith(':percorso')) return [];
    const percorso = r.path.startsWith('/') ? r.path : `${base.replace(/\/$/, '')}/${r.path}`.replace(/\/$/, '') || '/';
    const concreto = percorso.replace(/:id\([^)]*\)/g, '123');
    return [...(r.component || !r.children ? [concreto] : []), ...(r.children ? percorsiDi(r.children, percorso) : [])];
  });
}

const percorsi = [...new Set(percorsiDi(rotte))];
const preGenerate = new Set<string>(PAGINE_PRERENDER);

describe('_redirects per i Workers static assets', () => {
  it('ogni regola riscrive sulla shell /200 con stato 200 (mai /200.html, che risponde 307)', () => {
    expect(regole.length).toBeGreaterThan(0);
    for (const r of regole) expect(r, r.origine).toMatchObject({ destinazione: '/200', stato: '200' });
  });

  it('i percorsi fissi vengono prima di quelli con il carattere jolly', () => {
    const primoJolly = regole.findIndex((r) => r.origine.includes('*'));
    expect(regole.slice(primoJolly).every((r) => r.origine.includes('*'))).toBe(true);
  });

  it('ogni rotta senza HTML pre-generato ha una regola', () => {
    const mancanti = percorsi.filter((p) => !preGenerate.has(p) && !regole.some((r) => corrisponde(r, p)));
    expect(mancanti).toEqual([]);
    for (const p of ['/app', '/app/wallet', '/app/impostazioni', '/accedi', '/prova', '/carta/42']) {
      expect(percorsi.includes(p) || p === '/carta/42', p).toBe(true);
      expect(regole.some((r) => corrisponde(r, p)), p).toBe(true);
    }
  });

  it('le pagine pre-generate e i file statici sono serviti così come sono', () => {
    for (const p of [...preGenerate, '/assets/index.js', '/sw.js', '/manifest.webmanifest', '/api/dati/cambi']) {
      expect(regole.some((r) => corrisponde(r, p)), p).toBe(false);
    }
  });
});
