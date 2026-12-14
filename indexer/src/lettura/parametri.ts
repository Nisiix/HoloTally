/**
 * Parametri di lettura per chain. Non sono indirizzi: tempi medi dei blocchi, conferme prima di
 * considerare un blocco stabile e primo blocco dello storico (da fissare in Fase 0 al primo
 * blocco utile delle piattaforme, per non scorrere la chain dall'inizio).
 */
export interface ParametriEvm {
  secondiPerBlocco: number;
  conferme: number;
  bloccoIniziale: number;
  /** Blocchi massimi letti per indirizzo in un'esecuzione (lo storico lungo si completa in più passaggi). */
  blocchiPerLettura: number;
}

export const PARAMETRI_EVM: Readonly<Record<'polygon' | 'base', ParametriEvm>> = {
  polygon: { secondiPerBlocco: 2, conferme: 64, bloccoIniziale: 0, blocchiPerLettura: 2_000_000 },
  base: { secondiPerBlocco: 2, conferme: 20, bloccoIniziale: 0, blocchiPerLettura: 2_000_000 },
};

/** Pagine da 1000 firme di storico Solana lette per indirizzo in un'esecuzione. */
export const PAGINE_STORICO_SOLANA = 5;

export const CHAIN_EVM = ['polygon', 'base'] as const;
