/** Utilità condivise dai test dei gestori (non importate dagli index.ts). */
import type { VerificaToken } from './auth.ts';
import { LOG_MUTO } from './log.ts';
import type { ContatoreRichieste } from './limite-richieste.ts';

export const UTENTE_A = '00000000-0000-4000-8000-00000000000a';
export const UTENTE_B = '00000000-0000-4000-8000-00000000000b';
export const APP_URL = 'https://holotally.app';

export const BASE = { cors: { appUrl: APP_URL, sviluppo: false }, log: LOG_MUTO };

/** Token "tok-a" → utente A, "tok-b" → utente B. */
export const autenticaFinta: VerificaToken = async (token) =>
  token === 'tok-a' ? { id: UTENTE_A, email: 'a@esempio.it' } : token === 'tok-b' ? { id: UTENTE_B, email: null } : null;

export function richiesta(
  metodo: string,
  corpo?: unknown,
  o: { token?: string; intestazioni?: Record<string, string>; url?: string } = {},
): Request {
  const intestazioni: Record<string, string> = { Origin: APP_URL, ...o.intestazioni };
  if (o.token) intestazioni.Authorization = `Bearer ${o.token}`;
  return new Request(o.url ?? 'https://progetto.supabase.co/functions/v1/prova', {
    method: metodo,
    headers: intestazioni,
    body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
}

export async function leggi(r: Response): Promise<{ stato: number; corpo: any }> {
  return { stato: r.status, corpo: await r.json() };
}

/** Contatore delle richieste in memoria. */
export function contatoreInMemoria(): ContatoreRichieste & { conteggi: Map<string, number> } {
  const conteggi = new Map<string, number>();
  return {
    conteggi,
    async consuma(chiave, massimo) {
      const n = (conteggi.get(chiave) ?? 0) + 1;
      conteggi.set(chiave, n);
      return n <= massimo;
    },
  };
}
