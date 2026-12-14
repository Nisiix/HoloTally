/** Intestazioni CORS: solo l'origine di APP_URL, più localhost in sviluppo. */

export interface ConfigCors {
  /** URL pubblico dell'app (APP_URL). */
  appUrl: string;
  /** Vero sullo stack locale di Supabase: consente le origini localhost. */
  sviluppo: boolean;
}

const LOCALHOST = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export function origineDi(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function intestazioniCors(origine: string | null, cfg: ConfigCors): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const app = origineDi(cfg.appUrl);
  if (origine && cfg.sviluppo && LOCALHOST.test(origine)) return { ...base, 'Access-Control-Allow-Origin': origine };
  if (app) return { ...base, 'Access-Control-Allow-Origin': app };
  return base;
}
