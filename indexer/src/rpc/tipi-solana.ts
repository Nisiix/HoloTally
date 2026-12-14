/** Forma (parziale) delle risposte JSON-RPC di Solana usate dall'indicizzatore. */

export interface InfoFirma {
  signature: string;
  slot: number;
  err: unknown;
  blockTime: number | null;
}

export interface ChiaveConto {
  pubkey: string;
  signer?: boolean;
  writable?: boolean;
  source?: string;
}

/** Istruzione in jsonParsed: analizzata (`parsed`) o grezza (`data` in base58). */
export interface IstruzioneSolana {
  programId: string;
  program?: string;
  parsed?: { type?: string; info?: Record<string, unknown> } | string;
  accounts?: string[];
  data?: string;
  stackHeight?: number | null;
}

export interface SaldoToken {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

export interface TransazioneSolana {
  slot: number;
  blockTime: number | null;
  transaction: {
    signatures: string[];
    message: {
      accountKeys: Array<ChiaveConto | string>;
      instructions: IstruzioneSolana[];
    };
  };
  meta: {
    err: unknown;
    preTokenBalances?: SaldoToken[];
    postTokenBalances?: SaldoToken[];
    innerInstructions?: Array<{ index: number; instructions: IstruzioneSolana[] }>;
    logMessages?: string[];
    loadedAddresses?: { writable: string[]; readonly: string[] };
  } | null;
}

/** Asset restituito dal metodo DAS `getAsset` (solo i campi usati). */
export interface AssetDas {
  id: string;
  content?: {
    json_uri?: string;
    metadata?: { name?: string; attributes?: Array<{ trait_type?: string; value?: unknown }> };
  };
  ownership?: { owner?: string };
  grouping?: Array<{ group_key: string; group_value: string }>;
}
