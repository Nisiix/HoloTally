/** Validazione degli input lato server. Ogni errore diventa `input_non_valido`. */
import { ErroreApi } from './http.ts';

export type Corpo = Readonly<Record<string, unknown>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function eUuid(valore: unknown): valore is string {
  return typeof valore === 'string' && UUID.test(valore);
}

/** Legge il corpo JSON (un oggetto). Un corpo vuoto vale `{}`. */
export async function leggiCorpoJson(req: Request, maxByte = 10_000): Promise<Corpo> {
  const testo = await req.text();
  if (new TextEncoder().encode(testo).length > maxByte) throw new ErroreApi('input_non_valido', 'Richiesta troppo grande.');
  if (testo.trim() === '') return {};
  let dati: unknown;
  try {
    dati = JSON.parse(testo);
  } catch {
    throw new ErroreApi('input_non_valido', 'Il corpo della richiesta non è JSON valido.');
  }
  if (typeof dati !== 'object' || dati === null || Array.isArray(dati)) {
    throw new ErroreApi('input_non_valido', 'Il corpo della richiesta deve essere un oggetto JSON.');
  }
  return dati as Corpo;
}

export interface RegoleTesto {
  max: number;
  min?: number;
  formato?: RegExp;
}

function controllaTesto(valore: string, campo: string, r: RegoleTesto): string {
  const pulito = valore.trim();
  if (pulito.length < (r.min ?? 1) || pulito.length > r.max || (r.formato && !r.formato.test(pulito))) {
    throw new ErroreApi('input_non_valido', `Campo "${campo}" non valido.`);
  }
  return pulito;
}

export function testoObbligatorio(corpo: Corpo, campo: string, r: RegoleTesto): string {
  const valore = corpo[campo];
  if (typeof valore !== 'string') throw new ErroreApi('input_non_valido', `Campo "${campo}" mancante.`);
  return controllaTesto(valore, campo, r);
}

export function testoFacoltativo(corpo: Corpo, campo: string, r: RegoleTesto): string | null {
  const valore = corpo[campo];
  if (valore === undefined || valore === null || (typeof valore === 'string' && valore.trim() === '')) return null;
  if (typeof valore !== 'string') throw new ErroreApi('input_non_valido', `Campo "${campo}" non valido.`);
  return controllaTesto(valore, campo, r);
}

export function sceltaObbligatoria<T extends string>(corpo: Corpo, campo: string, valori: readonly T[]): T {
  const valore = corpo[campo];
  if (typeof valore !== 'string' || !(valori as readonly string[]).includes(valore)) {
    throw new ErroreApi('input_non_valido', `Campo "${campo}": valori ammessi ${valori.join(', ')}.`);
  }
  return valore as T;
}
