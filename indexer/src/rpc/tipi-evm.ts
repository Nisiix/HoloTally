/** Forma dei log EVM restituiti da eth_getLogs (campi esadecimali come da specifica). */
export interface LogEvm {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex: string;
  removed?: boolean;
  /** Presente solo su alcuni nodi recenti: evita una chiamata eth_getBlockByNumber. */
  blockTimestamp?: string;
}

export interface FiltroLog {
  indirizzi: string[];
  /** Posizione per posizione: null = qualsiasi, array = uno tra questi. */
  topics: Array<string | string[] | null>;
}
