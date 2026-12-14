/** Client Supabase con la chiave service role, verifica del JWT e contatore delle richieste (solo index.ts). */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VerificaToken } from './auth.ts';
import { env } from './ambiente.ts';
import { erroreDaDb } from './errori-db.ts';
import type { ContatoreRichieste } from './limite-richieste.ts';

export function clientServizio(): SupabaseClient {
  const url = env('SUPABASE_URL');
  const chiave = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !chiave) throw new Error('SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY mancanti');
  return createClient(url, chiave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export function verificaToken(client: SupabaseClient): VerificaToken {
  return async (token) => {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  };
}

export function contatoreSupabase(client: SupabaseClient): ContatoreRichieste {
  return {
    async consuma(chiave, massimo, finestraSecondi) {
      const { data, error } = await client.rpc('consuma_richiesta', { p_chiave: chiave, p_massimo: massimo, p_finestra_secondi: finestraSecondi });
      if (error) throw erroreDaDb(error);
      return data === true;
    },
  };
}

export async function proAttivo(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.from('impostazioni').select('valore').eq('chiave', 'pro_attivo').maybeSingle();
  if (error) throw erroreDaDb(error);
  return data?.valore === true;
}
