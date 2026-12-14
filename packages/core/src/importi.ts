/** Conversioni tra micro-USDC, USDC ed euro. */

export const MICRO_PER_USDC = 1_000_000;

export function microAUsdc(micro: number): number {
  return micro / MICRO_PER_USDC;
}

export function usdcAMicro(usdc: number): number {
  return Math.round(usdc * MICRO_PER_USDC);
}

/**
 * Converte micro-USDC in euro con il cambio del giorno (euro per 1 dollaro).
 * USDC è trattato come 1 USD: lo scarto dal dollaro è trascurabile per un riepilogo personale.
 */
export function microAEur(micro: number, eurPerUsd: number): number {
  if (!Number.isFinite(eurPerUsd) || eurPerUsd <= 0) {
    throw new RangeError('Cambio euro/dollaro non valido');
  }
  return arrotondaCentesimi(microAUsdc(micro) * eurPerUsd);
}

export function arrotondaCentesimi(valore: number): number {
  return Math.round((valore + Number.EPSILON) * 100) / 100;
}
