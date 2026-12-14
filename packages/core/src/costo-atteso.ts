/**
 * F7 · Costo atteso di una carta: quanto costa in media ottenere una carta di una fascia
 * aprendo pack. È un'informazione neutra: va sempre mostrata accanto al prezzo per
 * comprarla direttamente, senza verdetti né inviti ad aprire.
 */

export interface FasciaValore {
  /** Valore minimo e massimo della fascia in USD. */
  minUsd: number;
  maxUsd: number | null;
  /** Probabilità di estrarre una carta della fascia, 0-1. */
  probabilita: number;
  /** Valore medio dichiarato della fascia, se pubblicato. */
  valoreMedioUsd?: number;
}

export interface DatiPack {
  prezzoUsd: number;
  fasce: readonly FasciaValore[];
  /** Percentuale del valore restituita dal buyback, 0-1. 0 se il buyback non esiste. */
  quotaBuyback: number;
}

export interface CostoAtteso {
  aperturePreviste: number;
  /** Prezzo del pack × aperture previste. */
  costoLordoUsd: number;
  /** Costo lordo meno il buyback medio delle altre carte estratte. */
  costoNettoBuybackUsd: number;
}

export class DistribuzioneNonValida extends Error {}

function valoreMedio(f: FasciaValore): number {
  if (f.valoreMedioUsd !== undefined) return f.valoreMedioUsd;
  return f.maxUsd === null ? f.minUsd : (f.minUsd + f.maxUsd) / 2;
}

export function validaDistribuzione(fasce: readonly FasciaValore[]): void {
  const somma = fasce.reduce((s, f) => s + f.probabilita, 0);
  if (fasce.length === 0 || fasce.some((f) => f.probabilita < 0 || f.probabilita > 1)) {
    throw new DistribuzioneNonValida('Probabilità fuori intervallo');
  }
  if (Math.abs(somma - 1) > 0.01) throw new DistribuzioneNonValida('Le probabilità non sommano a 1');
}

/** Costo atteso per ottenere una carta della fascia indicata (indice in `fasce`). */
export function costoAttesoFascia(pack: DatiPack, indiceFascia: number): CostoAtteso | null {
  validaDistribuzione(pack.fasce);
  const obiettivo = pack.fasce[indiceFascia];
  if (!obiettivo) throw new RangeError('Fascia inesistente');
  if (obiettivo.probabilita === 0) return null;
  const p = obiettivo.probabilita;
  const altre = pack.fasce.filter((_, i) => i !== indiceFascia);
  const probAltre = 1 - p;
  const valoreAltre =
    probAltre > 0 ? altre.reduce((s, f) => s + f.probabilita * valoreMedio(f), 0) / probAltre : 0;
  const rientroPerApertura = probAltre * valoreAltre * pack.quotaBuyback;
  const arrot = (n: number) => Math.round(n * 100) / 100;
  return {
    aperturePreviste: arrot(1 / p),
    costoLordoUsd: arrot(pack.prezzoUsd / p),
    costoNettoBuybackUsd: arrot((pack.prezzoUsd - rientroPerApertura) / p),
  };
}

/** Indice della fascia che contiene un valore, o -1. */
export function fasciaDelValore(fasce: readonly FasciaValore[], valoreUsd: number): number {
  return fasce.findIndex((f) => valoreUsd >= f.minUsd && (f.maxUsd === null || valoreUsd < f.maxUsd));
}
