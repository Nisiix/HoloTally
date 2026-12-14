/**
 * Elenco delle strategie di decodifica e scelta in base al registro: si usano solo i
 * decodificatori delle piattaforme che hanno indirizzi registrati sulla chain.
 * Per aggiungere una piattaforma: nuovo file con un DecodificatoreSolana o DecodificatoreEvm,
 * poi aggiungerlo all'elenco qui sotto (vedi docs/INDICIZZATORE.md).
 */
import type { Registro } from '../registro.ts';
import { beezieBase } from './beezie-base.ts';
import { beezieSolana } from './beezie-solana.ts';
import { collectorCryptBase } from './collector-crypt-base.ts';
import { collectorCryptSolana } from './collector-crypt-solana.ts';
import { courtyardPolygon } from './courtyard-polygon.ts';
import { phygitalsSolana } from './phygitals-solana.ts';
import type { DecodificatoreEvm, DecodificatoreSolana } from './tipi.ts';

export const DECODIFICATORI_SOLANA: readonly DecodificatoreSolana[] = [collectorCryptSolana, phygitalsSolana, beezieSolana];
export const DECODIFICATORI_EVM: readonly DecodificatoreEvm[] = [courtyardPolygon, collectorCryptBase, beezieBase];

export function decodificatoriSolana(registro: Registro): DecodificatoreSolana[] {
  const presenti = registro.piattaformeSu('solana');
  return DECODIFICATORI_SOLANA.filter((d) => presenti.includes(d.piattaforma));
}

export function decodificatoriEvm(chain: 'polygon' | 'base', registro: Registro): DecodificatoreEvm[] {
  const presenti = registro.piattaformeSu(chain);
  return DECODIFICATORI_EVM.filter((d) => d.chain === chain && presenti.includes(d.piattaforma));
}

export * from './tipi.ts';
