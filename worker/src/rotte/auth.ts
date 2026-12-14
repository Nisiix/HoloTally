/**
 * /api/auth/* → Better Auth. Prima di inoltrare, l'invio e la verifica dei codici hanno un limite
 * sulla tabella limiti_richieste (D1, condivisa da tutte le istanze): chiavi HMAC dell'IP e
 * dell'email, mai in chiaro. Il limite in memoria di Better Auth vale per una sola istanza.
 */
import { hmacSha256Hex } from '../../../supabase/functions/_shared/cripto.ts';
import { ipDaRichiesta } from '../../../supabase/functions/_shared/limite-richieste.ts';
import { valore } from '../ambiente.ts';
import { PERCORSO_AUTH } from '../auth/index.ts';
import type { Ctx } from '../contesto.ts';
import { consumaRichiesta } from '../dati/index.ts';
import { errore } from '../http.ts';

const ORA = 3600;
/** Codici inviati: per IP e per indirizzo email, all'ora. */
export const MAX_INVII_IP = 10;
export const MAX_INVII_EMAIL = 5;
/** Tentativi di verifica per IP all'ora (Better Auth ne consente 5 per codice). */
export const MAX_VERIFICHE_IP = 30;

const INVIO = `${PERCORSO_AUTH}/email-otp/send-verification-otp`;
const VERIFICA = `${PERCORSO_AUTH}/sign-in/email-otp`;

async function emailDalCorpo(req: Request): Promise<string | null> {
  try {
    const testo = await req.clone().text();
    if (testo.length > 2000) return null;
    const corpo = JSON.parse(testo) as { email?: unknown };
    return typeof corpo.email === 'string' ? corpo.email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Risposta 429 se il limite è superato, null se la richiesta può proseguire. */
async function limita(req: Request, c: Ctx, percorso: string): Promise<Response | null> {
  if (req.method !== 'POST' || (percorso !== INVIO && percorso !== VERIFICA)) return null;
  const sale = valore(c.env, 'LIMITI_RICHIESTE_SALE');
  if (!sale) return errore('servizio_non_configurato');
  const ip = await hmacSha256Hex(sale, ipDaRichiesta(req) ?? 'sconosciuto');
  const controlli: [string, number][] =
    percorso === INVIO ? [[`otp-invio-ip:${ip}`, MAX_INVII_IP]] : [[`otp-verifica-ip:${ip}`, MAX_VERIFICHE_IP]];
  if (percorso === INVIO) {
    const email = await emailDalCorpo(req);
    if (email) controlli.push([`otp-invio-email:${await hmacSha256Hex(sale, email)}`, MAX_INVII_EMAIL]);
  }
  for (const [chiave, massimo] of controlli) {
    if (!(await consumaRichiesta(c.env.DB, chiave, massimo, ORA, c.d.ora()))) {
      c.log.avviso('limite_accesso', { percorso: percorso === INVIO ? 'invio' : 'verifica' });
      return errore('troppe_richieste');
    }
  }
  return null;
}

export async function gestisciAuth(req: Request, c: Ctx, url: URL): Promise<Response> {
  if (!c.auth) return errore('servizio_non_configurato');
  // Better Auth non segnala un invio fallito (per non rivelare quali email esistono): senza Resend
  // l'utente aspetterebbe un codice che non arriva, quindi si risponde subito che il servizio manca.
  if (url.pathname === INVIO && (!valore(c.env, 'RESEND_API_KEY') || !valore(c.env, 'EMAIL_MITTENTE'))) {
    return errore('servizio_non_configurato');
  }
  const bloccata = await limita(req, c, url.pathname);
  if (bloccata) return bloccata;
  return c.auth.handler(req);
}
