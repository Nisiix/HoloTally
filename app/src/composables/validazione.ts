import { famigliaIndirizzo, normalizzaIndirizzo, type FamigliaIndirizzo } from '@holotally/core';

export type ErroreIndirizzo = 'indirizzoVuoto' | 'indirizzoNonValido' | 'indirizzoChecksum';

export type EsitoIndirizzo =
  | { ok: true; famiglia: FamigliaIndirizzo; indirizzo: string }
  | { ok: false; errore: ErroreIndirizzo };

const FORMA_EVM = /^0x[0-9a-fA-F]{40}$/;

/** Valida l'indirizzo di un wallet con @holotally/core e restituisce la forma da salvare. */
export function validaIndirizzo(testo: string): EsitoIndirizzo {
  const pulito = testo.trim();
  if (!pulito) return { ok: false, errore: 'indirizzoVuoto' };
  const famiglia = famigliaIndirizzo(pulito);
  if (famiglia) return { ok: true, famiglia, indirizzo: normalizzaIndirizzo(pulito) };
  // Forma giusta ma maiuscole e minuscole non coerenti con il checksum EIP-55.
  if (FORMA_EVM.test(pulito)) return { ok: false, errore: 'indirizzoChecksum' };
  return { ok: false, errore: 'indirizzoNonValido' };
}

export function validaEmail(testo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(testo.trim());
}

export function validaCodice(testo: string): boolean {
  return /^\d{6}$/.test(testo.trim());
}

/** Importo in euro scritto con virgola o punto; null se non è un numero maggiore di zero. */
export function leggiImporto(testo: string): number | null {
  const n = Number(testo.trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}
