import { costoAttesoFascia, fasciaDelValore, microAUsdc, usdcAMicro, type DatiPack } from '@holotally/core';
import type { Carta, RegolaPack } from '../servizi/modelli.ts';

export interface CostoAttesoCarta {
  aperturePreviste: number;
  costoLordoMicro: number;
  costoNettoMicro: number;
}

/**
 * Costo atteso per ottenere una carta della stessa fascia di valore aprendo il suo pack (F7).
 * Null se mancano il prezzo del pack, la distribuzione pubblicata o il valore della carta.
 */
export function costoAttesoCarta(carta: Carta, regola: RegolaPack | null): CostoAttesoCarta | null {
  if (!regola?.fasce || regola.prezzoMicro === null || carta.valoreDichiaratoMicro === null) return null;
  const pack: DatiPack = {
    prezzoUsd: microAUsdc(regola.prezzoMicro),
    fasce: regola.fasce,
    quotaBuyback: regola.quotaBuyback ?? 0,
  };
  const indice = fasciaDelValore(pack.fasce, microAUsdc(carta.valoreDichiaratoMicro));
  if (indice < 0) return null;
  try {
    const costo = costoAttesoFascia(pack, indice);
    if (!costo) return null;
    return {
      aperturePreviste: costo.aperturePreviste,
      costoLordoMicro: usdcAMicro(costo.costoLordoUsd),
      costoNettoMicro: usdcAMicro(costo.costoNettoBuybackUsd),
    };
  } catch {
    // Distribuzione pubblicata non coerente (probabilità che non sommano a 1): nessun valore mostrato.
    return null;
  }
}
