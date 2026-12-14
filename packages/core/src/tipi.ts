/** Tipi di dominio condivisi da app, Edge Functions e indicizzatore. */

export const CHAIN = ['solana', 'polygon', 'base'] as const;
export type Chain = (typeof CHAIN)[number];

/** Famiglia di indirizzi: Polygon e Base condividono gli indirizzi Ethereum. */
export const FAMIGLIE = ['solana', 'evm'] as const;
export type FamigliaIndirizzo = (typeof FAMIGLIE)[number];

export const PIATTAFORME = ['collector_crypt', 'courtyard', 'phygitals', 'beezie'] as const;
export type Piattaforma = (typeof PIATTAFORME)[number];

export const TIPI_MOVIMENTO = [
  'acquisto_pack',
  'buyback',
  'vendita',
  'acquisto_mercato',
  'trasferimento_in',
  'trasferimento_out',
  'ritiro',
] as const;
export type TipoMovimento = (typeof TIPI_MOVIMENTO)[number];

export const RUOLI_INDIRIZZO = [
  'raccolta',
  'buyback',
  'distributore',
  'registro',
  'team',
  'minter',
  'operatore',
  'canale_carta',
  'commissioni',
  'factory',
  'programma',
  'token_pagamento',
  'interno',
] as const;
export type RuoloIndirizzo = (typeof RUOLI_INDIRIZZO)[number];

/** Movimento normalizzato. Gli importi sono in micro-USDC (6 decimali), interi. */
export interface Movimento {
  chain: Chain;
  tx: string;
  indiceEvento: number;
  data: string; // ISO 8601
  wallet: string;
  piattaforma: Piattaforma;
  tipo: TipoMovimento;
  importoMicro: number;
  token: string;
  stimato: boolean;
  cartaRif?: string | null;
  controparte?: string | null;
}

export interface IndirizzoPiattaforma {
  piattaforma: Piattaforma;
  chain: Chain;
  indirizzo: string;
  ruolo: RuoloIndirizzo;
  validoDa: string | null;
  validoA: string | null;
  fonte: string;
}

export const PERIODI_LIMITE = ['giorno', 'settimana', 'mese'] as const;
export type PeriodoLimite = (typeof PERIODI_LIMITE)[number];

export const CANALI_AVVISO = ['email', 'push'] as const;
export type CanaleAvviso = (typeof CANALI_AVVISO)[number];

export interface Limite {
  id: string;
  periodo: PeriodoLimite;
  piattaforma: Piattaforma | null;
  importoEur: number;
  canale: CanaleAvviso;
  attivo: boolean;
  ultimoAvviso: string | null;
}

export type Piano = 'free' | 'pro';
