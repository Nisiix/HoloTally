/**
 * Validazione lato server degli input dell'API. Si appoggia a quella delle Edge Functions
 * (supabase/functions/_shared/validazione.ts); ogni errore diventa `input_non_valido`.
 */
import { ErroreApi } from '../../supabase/functions/_shared/http.ts';
import { eUuid, type Corpo } from '../../supabase/functions/_shared/validazione.ts';

export {
  eUuid,
  leggiCorpoJson,
  sceltaObbligatoria,
  testoFacoltativo,
  testoObbligatorio,
  type Corpo,
} from '../../supabase/functions/_shared/validazione.ts';

export function nonValido(campo: string): never {
  throw new ErroreApi('input_non_valido', `Campo "${campo}" non valido.`);
}

export function uuid(valore: unknown, campo = 'id'): string {
  if (!eUuid(valore)) nonValido(campo);
  return valore.toLowerCase();
}

export function booleano(corpo: Corpo, campo: string): boolean {
  const v = corpo[campo];
  if (typeof v !== 'boolean') nonValido(campo);
  return v;
}

export function numeroIntero(valore: unknown, campo: string, min: number, max: number): number {
  const n = typeof valore === 'string' && /^-?\d+$/.test(valore.trim()) ? Number(valore) : valore;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < min || n > max) nonValido(campo);
  return n;
}

export function numeroDecimale(valore: unknown, campo: string, min: number, max: number): number {
  if (typeof valore !== 'number' || !Number.isFinite(valore) || valore < min || valore > max) nonValido(campo);
  return valore;
}

/** Scelta tra valori ammessi, oppure null se assente o null. */
export function sceltaFacoltativa<T extends string>(valore: unknown, campo: string, ammessi: readonly T[]): T | null {
  if (valore === undefined || valore === null) return null;
  if (typeof valore !== 'string' || !(ammessi as readonly string[]).includes(valore)) nonValido(campo);
  return valore as T;
}

export function scelta<T extends string>(valore: unknown, campo: string, ammessi: readonly T[]): T {
  const v = sceltaFacoltativa(valore, campo, ammessi);
  if (v === null) nonValido(campo);
  return v;
}

const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Data o istante ISO 8601 valido; restituisce la stringa originale. */
export function dataIso(valore: unknown, campo: string): string {
  if (typeof valore !== 'string' || valore.length > 40 || !ISO.test(valore) || Number.isNaN(new Date(valore).getTime())) nonValido(campo);
  return valore;
}

export function dataIsoFacoltativa(valore: unknown, campo: string): string | null {
  return valore === undefined || valore === null || valore === '' ? null : dataIso(valore, campo);
}

/** Giorno AAAA-MM-GG esistente. */
export function giorno(valore: unknown, campo: string): string {
  if (typeof valore !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valore)) nonValido(campo);
  const d = new Date(`${valore}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valore) nonValido(campo);
  return valore;
}

/** Testo semplice con lunghezza massima (anche vuoto se `min` è 0). */
export function testo(valore: unknown, campo: string, max: number, min = 1): string {
  if (typeof valore !== 'string' || valore.length < min || valore.length > max) nonValido(campo);
  return valore;
}

export function testoONull(valore: unknown, campo: string, max: number): string | null {
  return valore === undefined || valore === null ? null : testo(valore, campo, max);
}

/** Elenco con lunghezza massima, ogni elemento convertito da `voce`. */
export function elenco<T>(valore: unknown, campo: string, max: number, voce: (v: unknown, i: number) => T): T[] {
  if (!Array.isArray(valore) || valore.length > max) nonValido(campo);
  return valore.map(voce);
}

export function oggetto(valore: unknown, campo: string): Corpo {
  if (typeof valore !== 'object' || valore === null || Array.isArray(valore)) nonValido(campo);
  return valore as Corpo;
}
