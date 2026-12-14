/** Limite delle richieste anonime per IP. Nel database finisce solo un HMAC dell'IP, mai l'IP. */
import { ErroreApi } from './http.ts';
import { hmacSha256Hex } from './cripto.ts';

export interface ContatoreRichieste {
  /** Chiama public.consuma_richiesta: vero se la richiesta rientra nel limite. */
  consuma(chiave: string, massimo: number, finestraSecondi: number): Promise<boolean>;
}

export interface OpzioniLimite {
  contatore: ContatoreRichieste;
  sale: string | undefined;
  prefisso: string;
  massimo: number;
  finestraSecondi: number;
}

/** IP del client: prima le intestazioni impostate dal proxy di Supabase, poi il primo di X-Forwarded-For. */
export function ipDaRichiesta(req: Request): string | null {
  const diretto = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip');
  if (diretto?.trim()) return diretto.trim();
  const primo = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return primo || null;
}

export async function limitaAnonimo(req: Request, o: OpzioniLimite): Promise<void> {
  if (!o.sale) throw new ErroreApi('servizio_non_configurato');
  const chiave = `${o.prefisso}:${await hmacSha256Hex(o.sale, ipDaRichiesta(req) ?? 'sconosciuto')}`;
  if (!(await o.contatore.consuma(chiave, o.massimo, o.finestraSecondi))) {
    throw new ErroreApi('troppe_richieste', 'Troppe richieste: riprova tra un po\'.');
  }
}

/** Limite per utente autenticato (ad esempio richieste di nonce o notifiche di prova). */
export async function limitaUtente(contatore: ContatoreRichieste, prefisso: string, utente: string, massimo: number, finestraSecondi: number): Promise<void> {
  if (!(await contatore.consuma(`${prefisso}:${utente}`, massimo, finestraSecondi))) {
    throw new ErroreApi('troppe_richieste', 'Troppe richieste: riprova tra un po\'.');
  }
}
