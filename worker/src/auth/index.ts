/**
 * Accesso con Better Auth su D1: codice via email (OTP di 6 cifre, mai password: il piano gratuito
 * concede 10 ms di CPU per richiesta) e Google quando i segreti sono configurati.
 * Sessione in un cookie httpOnly, Secure, SameSite=Lax con prefisso `holotally`, sullo stesso
 * dominio dell'app: nessun token nel browser. Gli id sono uuid (gli altri moduli li validano così).
 */
import { betterAuth } from 'better-auth';
import { emailOTP } from 'better-auth/plugins';
import { creaMittenteResend } from '../../../supabase/functions/_shared/email.ts';
import { conTimeout } from '../../../supabase/functions/_shared/rete.ts';
import type { Log } from '../../../supabase/functions/_shared/log.ts';
import { origineApp, valore, type Dipendenze, type Env } from '../ambiente.ts';
import { linguaDa, testiCodice } from './testi.ts';

export const PERCORSO_AUTH = '/api/auth';
export const PREFISSO_COOKIE = 'holotally';
export const DURATA_CODICE_SECONDI = 600;
const GIORNO = 86_400;

export interface Utente {
  id: string;
  email: string | null;
}

/** Toglie dai messaggi di Better Auth indirizzi email e token prima di scriverli nei log. */
export function ripulisciMessaggio(messaggio: string): string {
  return messaggio
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '[email]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[valore]')
    .slice(0, 200);
}

function opzioni(env: Env, d: Dipendenze, log: Log) {
  const origine = origineApp(env);
  const segreto = valore(env, 'BETTER_AUTH_SECRET');
  if (!origine || !segreto) return null;
  const googleId = valore(env, 'GOOGLE_CLIENT_ID');
  const googleSegreto = valore(env, 'GOOGLE_CLIENT_SECRET');
  const fetchEsterno = conTimeout(d.fetch, 10_000);

  return {
    appName: 'HoloTally',
    baseURL: origine,
    basePath: PERCORSO_AUTH,
    secret: segreto,
    database: env.DB,
    trustedOrigins: [origine],
    telemetry: { enabled: false },
    session: { expiresIn: 30 * GIORNO, updateAge: GIORNO },
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    // Better Auth tiene il proprio limite in memoria; l'invio dei codici ha anche quello su D1 (rotte/auth.ts).
    rateLimit: { enabled: true, storage: 'memory' as const, window: 60, max: 60 },
    advanced: {
      cookiePrefix: PREFISSO_COOKIE,
      useSecureCookies: true,
      // Esplicito: Better Auth lo disattiva da solo quando NODE_ENV è "test".
      disableOriginCheck: false,
      disableCSRFCheck: false,
      defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/' },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      database: { generateId: 'uuid' as const },
    },
    logger: {
      level: 'warn' as const,
      log: (livello: string, messaggio: string) =>
        (livello === 'error' ? log.errore : log.avviso)('better_auth', { livello, testo: ripulisciMessaggio(messaggio) }),
    },
    ...(googleId && googleSegreto
      ? { socialProviders: { google: { clientId: googleId, clientSecret: googleSegreto, prompt: 'select_account' as const } } }
      : {}),
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: DURATA_CODICE_SECONDI,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        // Il limite vero è su D1 (rotte/auth.ts): questo, in memoria, vale per una sola istanza.
        rateLimit: { window: 60, max: 5 },
        async sendVerificationOTP({ email, otp }, ctx) {
          const chiave = valore(env, 'RESEND_API_KEY');
          const mittente = valore(env, 'EMAIL_MITTENTE');
          if (!chiave || !mittente) {
            log.errore('codice_non_inviato', { motivo: 'email_non_configurata' });
            throw new Error('Email non configurata');
          }
          const testi = testiCodice(otp, linguaDa(ctx?.request?.headers.get('accept-language') ?? ctx?.headers?.get('accept-language')));
          await creaMittenteResend({ chiave, mittente, fetch: fetchEsterno }).invia({ a: email, ...testi });
          log.info('codice_inviato');
        },
      }),
    ],
  };
}

function crea(env: Env, d: Dipendenze, log: Log) {
  const o = opzioni(env, d, log);
  return o ? betterAuth(o) : null;
}

export type Auth = NonNullable<ReturnType<typeof crea>>;

/** Un'istanza per ambiente (l'inizializzazione costa CPU: si fa una volta per isolate). */
const cache = new WeakMap<Env, Auth | null>();

/** Better Auth configurato, o null se mancano APP_URL o BETTER_AUTH_SECRET. */
export function authPer(env: Env, d: Dipendenze, log: Log): Auth | null {
  if (!cache.has(env)) cache.set(env, crea(env, d, log));
  return cache.get(env) ?? null;
}

/** Utente della sessione nel cookie, o null. Gli errori diventano "nessuna sessione". */
export async function utenteDaSessione(auth: Auth | null, req: Request): Promise<Utente | null> {
  if (!auth) return null;
  try {
    const s = await auth.api.getSession({ headers: req.headers });
    return s?.user ? { id: s.user.id, email: s.user.email ?? null } : null;
  } catch {
    return null;
  }
}

/**
 * Intestazioni Set-Cookie che cancellano i cookie di sessione nel browser
 * (dopo l'eliminazione dell'account, quando la sessione non esiste più nel database).
 */
export async function cookieDiUscita(auth: Auth): Promise<string[]> {
  const contesto = await auth.$context;
  const nomi = [contesto.authCookies.sessionToken.name, contesto.authCookies.sessionData.name, contesto.authCookies.dontRememberToken.name];
  return nomi.map((nome) => `${nome}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);
}
