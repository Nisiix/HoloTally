/**
 * Chiamate alle Edge Functions. Ogni funzione risponde con JSON; in caso di errore
 * con `{ errore: { codice } }` e uno stato HTTP non 2xx.
 */
import { ErroreServizio, codiceDa, eCodiceErrore } from './errori.ts';
import { supabase } from './supabase.ts';

export type NomeFunzione =
  | 'anteprima'
  | 'certificato'
  | 'wallet-nonce'
  | 'wallet-verifica'
  | 'push-prova'
  | 'stripe-checkout'
  | 'stripe-portale'
  | 'account-elimina';

const TIMEOUT_MS = 20_000;

/** Legge il codice d'errore dal corpo della risposta di una funzione, se c'è. */
export async function codiceDaRisposta(risposta: unknown): Promise<string | null> {
  if (!risposta || typeof (risposta as Response).json !== 'function') return null;
  try {
    const corpo = (await (risposta as Response).clone().json()) as { errore?: { codice?: unknown } };
    const codice = corpo?.errore?.codice;
    return typeof codice === 'string' ? codice : null;
  } catch {
    return null;
  }
}

export async function invoca<T>(nome: NomeFunzione, corpo: Record<string, unknown> = {}): Promise<T> {
  const controllo = new AbortController();
  const timer = setTimeout(() => controllo.abort(), TIMEOUT_MS);
  try {
    const client = await supabase();
    const { data, error } = await client.functions.invoke<T>(nome, { body: corpo, signal: controllo.signal });
    if (error) {
      const contesto = (error as { context?: unknown }).context;
      const codice = await codiceDaRisposta(contesto);
      if (eCodiceErrore(codice)) throw new ErroreServizio(codice);
      if (contesto instanceof Response && contesto.status === 429) throw new ErroreServizio('troppe_richieste');
      if (contesto instanceof Response && contesto.status === 404) throw new ErroreServizio('non_trovato');
      const nomeErrore = (error as { name?: string }).name;
      if (nomeErrore === 'FunctionsFetchError' || nomeErrore === 'FunctionsRelayError') throw new ErroreServizio('rete');
      throw new ErroreServizio(codiceDa(error));
    }
    return data as T;
  } catch (e) {
    if (e instanceof ErroreServizio) throw e;
    throw new ErroreServizio(controllo.signal.aborted ? 'rete' : codiceDa(e));
  } finally {
    clearTimeout(timer);
  }
}
