/** Verifica dell'utente (iniettata: sul Worker dalla sessione di Better Auth) e controllo della chiave di servizio per le chiamate tra server. */
import { ErroreApi } from './http.ts';
import { ugualiTempoCostante } from './cripto.ts';

export interface Utente {
  id: string;
  email: string | null;
}

/** Verifica un JWT e restituisce l'utente, o null se non valido. Implementata con supabase.auth.getUser. */
export type VerificaToken = (token: string) => Promise<Utente | null>;

export function tokenBearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '');
  return m ? m[1]! : null;
}

export async function utenteRichiesto(req: Request, verifica: VerificaToken): Promise<Utente> {
  const token = tokenBearer(req);
  if (!token) throw new ErroreApi('non_autenticato');
  let utente: Utente | null;
  try {
    utente = await verifica(token);
  } catch {
    utente = null;
  }
  if (!utente) throw new ErroreApi('non_autenticato');
  return utente;
}

export function eChiaveServizio(req: Request, chiave: string | undefined): boolean {
  const token = tokenBearer(req);
  return Boolean(chiave) && token !== null && ugualiTempoCostante(token, chiave!);
}
