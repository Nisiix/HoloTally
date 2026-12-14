/**
 * Client Supabase con la chiave pubblicabile, caricato a richiesta (import dinamico) così
 * le pagine pubbliche non scaricano la libreria. Se la configurazione manca, l'app parte
 * comunque e le aree che ne hanno bisogno mostrano "servizio non configurato".
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { configurazione } from '../config.ts';
import { ErroreServizio } from './errori.ts';

let client: Promise<SupabaseClient> | null = null;
let clientDiTest: SupabaseClient | null | undefined;

export function serviziConfigurati(): boolean {
  if (clientDiTest !== undefined) return clientDiTest !== null;
  return Boolean(configurazione.supabaseUrl && configurazione.supabaseChiave);
}

/** Client Supabase; se manca la configurazione lancia `servizio_non_configurato`. */
export function supabase(): Promise<SupabaseClient> {
  if (clientDiTest !== undefined) {
    return clientDiTest ? Promise.resolve(clientDiTest) : Promise.reject(new ErroreServizio('servizio_non_configurato'));
  }
  const { supabaseUrl, supabaseChiave } = configurazione;
  if (!supabaseUrl || !supabaseChiave) return Promise.reject(new ErroreServizio('servizio_non_configurato'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(supabaseUrl, supabaseChiave, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    }),
  );
  return client;
}

/** Solo per i test: sostituisce il client (null = servizi non configurati, undefined = reale). */
export function impostaClientPerTest(c: SupabaseClient | null | undefined): void {
  clientDiTest = c;
}
