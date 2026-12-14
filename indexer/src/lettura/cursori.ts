/**
 * Cursori delle letture incrementali, salvati come testo in `stato_indicizzatore.ultimo_cursore`.
 * Solana: JSON con, per ogni conto letto (wallet e suoi conti USDC), la firma più recente già letta,
 * la firma più vecchia raggiunta nello storico e se lo storico è completo.
 * EVM: numero dell'ultimo blocco letto, in decimale.
 */

export interface StatoConto {
  recente: string | null;
  storicoDa: string | null;
  completo: boolean;
}

export interface CursoreSolana {
  conti: Record<string, StatoConto>;
}

export function codificaCursoreSolana(c: CursoreSolana): string {
  return JSON.stringify(c);
}

export function leggiCursoreSolana(testo: string | null): CursoreSolana | null {
  if (!testo) return null;
  try {
    const valore = JSON.parse(testo) as Partial<CursoreSolana>;
    if (typeof valore !== 'object' || valore === null || typeof valore.conti !== 'object' || valore.conti === null) return null;
    return { conti: valore.conti };
  } catch {
    return null;
  }
}

export function leggiCursoreEvm(testo: string | null): number | null {
  if (!testo || !/^\d+$/.test(testo)) return null;
  return Number(testo);
}
