/**
 * API del Worker simulata nei test e2e: le chiamate a /api (stessa origine dell'app) sono
 * intercettate, nessuna rete. Ogni percorso senza risposta prevista risponde 404 non_trovato.
 */
import type { Page, Request } from '@playwright/test';

export type Gestore = (richiesta: Request) => { stato?: number; corpo?: unknown } | unknown;

/** Le chiavi sono `METODO /api/percorso` (senza query); il valore è il corpo JSON o un gestore. */
export async function simulaApi(page: Page, risposte: Record<string, unknown>): Promise<Request[]> {
  const ricevute: Request[] = [];
  await page.route('**/api/**', async (route) => {
    const richiesta = route.request();
    const url = new URL(richiesta.url());
    ricevute.push(richiesta);
    const chiave = `${richiesta.method()} ${url.pathname}`;
    const voce = risposte[chiave];
    if (voce === undefined) {
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ errore: { codice: 'non_trovato' } }) });
    }
    const esito = typeof voce === 'function' ? (voce as Gestore)(richiesta) : voce;
    const { stato, corpo } =
      esito && typeof esito === 'object' && 'stato' in esito ? (esito as { stato: number; corpo?: unknown }) : { stato: 200, corpo: esito };
    return route.fulfill({ status: stato, contentType: 'application/json', body: JSON.stringify(corpo ?? null) });
  });
  return ricevute;
}

/** Risposta con stato HTTP esplicito. */
export const conStato = (stato: number, corpo?: unknown) => ({ stato, corpo });
