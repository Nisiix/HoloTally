/**
 * Configurazione pubblica letta da `.env` (solo variabili VITE_*, finiscono nel browser).
 * L'API è sempre sulla stessa origine dell'app (`/api`), quindi non ha variabili: senza
 * VAPID mancano solo le notifiche push, senza VITE_SITE_URL vale l'origine della pagina.
 */
export interface ConfigurazioneApp {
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
    vapidPubblica: pulisci(env.VITE_VAPID_PUBLIC_KEY),
    urlSito: (pulisci(env.VITE_SITE_URL) ?? origine).replace(/\/+$/, ''),
  };
}

export const configurazione = leggiConfigurazione();

/** Indirizzo per l'assistenza mostrato nella Guida. Da confermare quando il dominio è registrato. */
export const EMAIL_CONTATTO = 'supporto@holotally.app';

/** Telefono Verde Nazionale per le problematiche legate al gioco d'azzardo (ISS). */
export const TELEFONO_VERDE_ISS = '800 558 822';
