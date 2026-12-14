/** Eventi EVM usati dai decodificatori (topic calcolati dalla firma) e utilità sui log. */
import { decodificaParole, indirizzoDaTopic, parolaComeIndirizzo, topicEvento, topicIndirizzo } from '../rpc/abi.ts';
import type { FiltroLog } from '../rpc/tipi-evm.ts';
import type { LogDatato } from './tipi.ts';

/**
 * Firme degli eventi (docs/DATI-ONCHAIN.md). PaidWithSignature: la firma completa non è documentata;
 * si assume la stessa di Paid. DA VERIFICARE in Fase 0 sul contratto verificato.
 */
export const FIRME_EVENTI = {
  transfer: 'Transfer(address,address,uint256)',
  paid: 'Paid(address,address,uint256,string)',
  paidWithSignature: 'PaidWithSignature(address,address,uint256,string)',
  soldBack: 'SoldBack(address,uint256,uint256,uint256)',
  tokenPurchasedAndMinted: 'TokenPurchasedAndMinted(address,address,uint256,address,uint256)',
  tradeExecuted: 'TradeExecuted(address,address,uint256,address,uint256,bytes,uint256)',
  played: 'Played(address,uint256)',
  clawMachineCreated: 'ClawMachineCreated(address)',
} as const;

export const EVENTI = Object.fromEntries(
  Object.entries(FIRME_EVENTI).map(([nome, firma]) => [nome, topicEvento(firma)]),
) as Record<keyof typeof FIRME_EVENTI, string>;

export const numeroLog = (l: { logIndex: string }): number => Number(l.logIndex);
export const numeroBloccoLog = (l: { blockNumber: string }): number => Number(l.blockNumber);
export const indirizzoTopic = (l: LogDatato, i: number): string | null => {
  const t = l.topics[i];
  return t ? indirizzoDaTopic(t) : null;
};
export const uintTopic = (l: LogDatato, i: number): bigint | null => {
  const t = l.topics[i];
  return t ? BigInt(t) : null;
};
export const parole = (l: LogDatato): bigint[] => decodificaParole(l.data);
export { parolaComeIndirizzo, topicIndirizzo };

/** Log in ordine di blocco e di indice: rende l'uscita dei decodificatori deterministica. */
export function inOrdine(log: readonly LogDatato[]): LogDatato[] {
  return [...log].sort((a, b) => numeroBloccoLog(a) - numeroBloccoLog(b) || numeroLog(a) - numeroLog(b));
}

/** Tiene solo i filtri utilizzabili: un filtro senza indirizzi leggerebbe i log di tutti i contratti. */
export function filtriValidi(filtri: FiltroLog[]): FiltroLog[] {
  return filtri.filter((f) => f.indirizzi.length > 0 && f.topics.every((t) => !Array.isArray(t) || t.length > 0));
}
