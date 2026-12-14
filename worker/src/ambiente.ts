/**
 * Ambiente del Worker: binding e variabili (wrangler.jsonc) e segreti (`wrangler secret put`).
 * Nessun valore è scritto nel codice: un servizio senza la sua variabile risponde
 * `servizio_non_configurato` invece di fallire.
 */

export interface Env {
  DB: D1Database;
  /** Sito statico (app/dist). Assente nei test. */
  ASSETS?: Fetcher;

  // ── Variabili (non segrete) ──
  /** URL pubblico dell'app, ad esempio https://holotally.<account>.workers.dev */
  APP_URL?: string;
  EMAIL_MITTENTE?: string;
  STRIPE_PRICE_MENSILE?: string;
  STRIPE_PRICE_ANNUALE?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_SUBJECT?: string;

  // ── Segreti ──
  BETTER_AUTH_SECRET?: string;
  RESEND_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  VAPID_PRIVATE_KEY?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PSA_API_TOKEN?: string;
  SOLANA_RPC_URL?: string;
  POLYGON_RPC_URL?: string;
  BASE_RPC_URL?: string;
  INDICIZZATORE_TOKEN?: string;
  LIMITI_RICHIESTE_SALE?: string;
}

export type NomeVariabile = Exclude<keyof Env, 'DB' | 'ASSETS'>;

/** Valore della variabile senza spazi, o undefined se assente o vuota. */
export function valore(env: Env, nome: NomeVariabile): string | undefined {
  const v = env[nome];
  if (typeof v !== 'string') return undefined;
  const pulito = v.trim();
  return pulito === '' ? undefined : pulito;
}

/** Origine di APP_URL (schema, host e porta), o null se manca o non è un URL. */
export function origineApp(env: Env): string | null {
  try {
    return new URL(valore(env, 'APP_URL') ?? '').origin;
  } catch {
    return null;
  }
}

/** Dipendenze sostituibili nei test: chiamate esterne e orologio. */
export interface Dipendenze {
  fetch: typeof fetch;
  ora: () => Date;
  /** Righe di log (JSON): console.log in produzione. */
  scrivi: (riga: string) => void;
}
