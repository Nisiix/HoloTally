/** Chiamata finale agli avvisi del Worker dopo l'indicizzazione (best effort, una sola POST). */
import { scarica } from '../http.ts';
import { PERCORSO_INDICIZZATORE } from '../repository/http.ts';

export interface AccessoApi {
  /** URL del Worker senza barra finale. */
  apiUrl: string;
  token: string;
}

export async function chiamaAvvisi(a: AccessoApi, fetchFn?: typeof fetch): Promise<void> {
  await scarica(`${a.apiUrl}${PERCORSO_INDICIZZATORE}/avvisi`, {
    metodo: 'POST',
    corpo: '{}',
    intestazioni: { authorization: `Bearer ${a.token}`, 'content-type': 'application/json' },
    erroreJson: true,
    // Una sola POST: ripeterla potrebbe inviare due volte gli stessi avvisi.
    tentativi: 1,
    timeoutMs: 60_000,
    ...(fetchFn ? { fetch: fetchFn } : {}),
  });
}
