/**
 * Configurazione pubblica letta da `.env` (solo variabili VITE_*, finiscono nel browser).
 * Se mancano, l'app parte comunque: le pagine pubbliche funzionano e le aree che
 * richiedono Supabase mostrano lo stato "servizio non configurato".
 */
export interface ConfigurazioneApp {
  supabaseUrl: string | null;
  supabaseChiave: string | null;
  vapidPubblica: string | null;
  urlSito: string;
}

function pulisci(valore: string | undefined): string | null {
  const v = valore?.trim();
  return v ? v : null;
}

export function leggiConfigurazione(env: Partial<ImportMetaEnv> = import.meta.env): ConfigurazioneApp {
  // Senza VITE_SITE_URL: origine della pagina più la sottocartella di pubblicazione (BASE_URL).
  const origine = (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173') + (env.BASE_URL ?? '/');
  return {
    supabaseUrl: pulisci(env.VITE_SUPABASE_URL),
    supabaseChiave: pulisci(env.VITE_SUPABASE_PUBLISHABLE_KEY),
    vapidPubblica: pulisci(env.VITE_VAPID_PUBLIC_KEY),
    urlSito: (pulisci(env.VITE_SITE_URL) ?? origine).replace(/\/+$/, ''),
  };
}

export const configurazione = leggiConfigurazione();

/** Indirizzo per l'assistenza mostrato nella Guida. Da confermare quando il dominio è registrato. */
export const EMAIL_CONTATTO = 'supporto@holotally.app';

/** Telefono Verde Nazionale per le problematiche legate al gioco d'azzardo (ISS). */
export const TELEFONO_VERDE_ISS = '800 558 822';
