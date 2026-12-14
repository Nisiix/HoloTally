/**
 * Chiamate alle funzioni del Worker: `POST /api/funzioni/<nome>` con corpo JSON. In caso di
 * errore rispondono con `{ errore: { codice } }` e uno stato HTTP non 2xx (vedi `http.ts`).
 */
import { chiamaApi } from './http.ts';

export type NomeFunzione =
  | 'anteprima'
  | 'certificato'
  | 'wallet-nonce'
  | 'wallet-verifica'
  | 'push-prova'
  | 'stripe-checkout'
  | 'stripe-portale'
  | 'account-elimina';

export function invoca<T>(nome: NomeFunzione, corpo: Record<string, unknown> = {}): Promise<T> {
  return chiamaApi<T>('POST', `/funzioni/${nome}`, { corpo });
}
