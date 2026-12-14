/**
 * Configurazione dell'indicizzatore dalle variabili d'ambiente (nomi in docs/CONFIGURAZIONE.md).
 * Supabase è obbligatorio; le chain senza URL RPC vengono saltate con un avviso.
 * I messaggi d'errore riportano i nomi delle variabili, mai i valori.
 */
import type { Chain } from '@holotally/core';

export class ErroreConfigurazione extends Error {
  constructor(messaggio: string) {
    super(messaggio);
    this.name = 'ErroreConfigurazione';
  }
}

export interface Config {
  supabaseUrl: string;
  serviceRoleKey: string;
  rpc: Partial<Record<Chain, string>>;
  /** Avvisi non bloccanti, già senza dati sensibili. */
  avvisi: string[];
}

const VARIABILI_RPC: ReadonlyArray<[Chain, string]> = [
  ['solana', 'SOLANA_RPC_URL'],
  ['polygon', 'POLYGON_RPC_URL'],
  ['base', 'BASE_RPC_URL'],
];

function eUrl(valore: string): boolean {
  try {
    const u = new URL(valore);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function caricaConfig(env: Record<string, string | undefined> = process.env): Config {
  const valore = (nome: string) => env[nome]?.trim() || undefined;
  const mancanti = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter((n) => !valore(n));
  if (mancanti.length > 0) throw new ErroreConfigurazione(`Variabili d'ambiente mancanti: ${mancanti.join(', ')}`);
  const nonValidi = ['SUPABASE_URL', ...VARIABILI_RPC.map(([, n]) => n)].filter((n) => valore(n) && !eUrl(valore(n)!));
  if (nonValidi.length > 0) throw new ErroreConfigurazione(`URL non validi in: ${nonValidi.join(', ')}`);

  const rpc: Partial<Record<Chain, string>> = {};
  const avvisi: string[] = [];
  for (const [chain, nome] of VARIABILI_RPC) {
    const url = valore(nome);
    if (url) rpc[chain] = url;
    else avvisi.push(`${nome} assente: ${chain} saltata`);
  }
  return { supabaseUrl: valore('SUPABASE_URL')!.replace(/\/+$/, ''), serviceRoleKey: valore('SUPABASE_SERVICE_ROLE_KEY')!, rpc, avvisi };
}
