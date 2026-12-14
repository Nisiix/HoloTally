import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router';

export interface StatoAccesso {
  autenticato: boolean;
}

/** Destinazione dopo l'accesso: solo percorsi interni dell'area riservata, mai URL esterni. */
export function destinazioneSicura(dopo: unknown): string {
  if (typeof dopo !== 'string') return '/app';
  if (!dopo.startsWith('/app') || dopo.startsWith('//') || dopo.includes('\\')) return '/app';
  return dopo;
}

/**
 * Regola della guardia: le pagine con `richiedeAccesso` portano ad Accedi se manca la sessione
 * (anche quando l'API non risponde: la sessione risulta assente); Accedi porta all'area
 * riservata se l'utente è già dentro.
 */
export function decidiAccesso(
  rotta: Pick<RouteLocationNormalized, 'fullPath' | 'meta' | 'query'>,
  stato: StatoAccesso,
): true | RouteLocationRaw {
  if (rotta.meta.richiedeAccesso && !stato.autenticato) {
    return { path: '/accedi', query: { dopo: rotta.fullPath } };
  }
  if (rotta.meta.soloOspiti && stato.autenticato) {
    return destinazioneSicura(rotta.query.dopo);
  }
  return true;
}
