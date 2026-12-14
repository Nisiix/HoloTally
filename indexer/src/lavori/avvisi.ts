/** Chiamata finale all'Edge Function `avvisi` dopo l'indicizzazione (best effort, una sola POST). */
import { scarica } from '../http.ts';

export interface AccessoSupabase {
  supabaseUrl: string;
  serviceRoleKey: string;
}

export async function chiamaAvvisi(a: AccessoSupabase, fetchFn?: typeof fetch): Promise<void> {
  await scarica<string>(`${a.supabaseUrl}/functions/v1/avvisi`, {
    metodo: 'POST',
    corpo: JSON.stringify({ origine: 'indicizzatore' }),
    intestazioni: { authorization: `Bearer ${a.serviceRoleKey}`, 'content-type': 'application/json' },
    formato: 'testo',
    // Una sola POST: ripeterla potrebbe inviare due volte gli stessi avvisi.
    tentativi: 1,
    timeoutMs: 60_000,
    ...(fetchFn ? { fetch: fetchFn } : {}),
  });
}
