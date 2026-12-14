/**
 * Interfaccia comune dei decodificatori (pattern Strategy): uno per piattaforma e chain.
 * Ricevono dati già letti dalla blockchain e il registro; non fanno chiamate di rete e non
 * dipendono dal database. Restituiscono movimenti normalizzati per il wallet seguito.
 */
import type { Chain, Movimento, Piattaforma } from '@holotally/core';
import type { Registro } from '../registro.ts';
import type { TransazioneSolana } from '../rpc/tipi-solana.ts';
import type { FiltroLog, LogEvm } from '../rpc/tipi-evm.ts';

/**
 * Condizioni che richiedono il contesto storico del wallet, verificate da `applicaCondizioni`:
 * - richiede_acquisti_pack: è un buyback solo se il wallet ha anche comprato pack sulla piattaforma.
 */
export type Condizione = 'richiede_acquisti_pack';

export interface MovimentoDecodificato extends Movimento {
  condizione?: Condizione;
}

export interface RichiestaPrezzoPack {
  piattaforma: Piattaforma;
  chain: Chain;
  /** Contratto che ha emesso la carta (minter o canale carta). */
  contratto: string;
  data: string;
}

export interface OpzioniDecodifica {
  /** Prezzo del pack in micro-USDC per stimare i pagamenti con carta; null se non noto. */
  prezzoPack?: (r: RichiestaPrezzoPack) => number | null;
  /** Buyback Beezie su Base tramite BidRouter: ricostruzione da validare in Fase 0, spenta di default. */
  beezieBaseBuyback?: boolean;
  /** Avvisi non bloccanti (es. token di pagamento non registrato), senza dati personali. */
  segnala?: (motivo: string) => void;
}

export interface ContestoDecodifica {
  /** Wallet seguito, in forma normalizzata (EVM minuscolo). */
  wallet: string;
  registro: Registro;
  opzioni?: OpzioniDecodifica;
}

export interface DecodificatoreSolana {
  readonly piattaforma: Piattaforma;
  readonly chain: 'solana';
  decodifica(tx: TransazioneSolana, ctx: ContestoDecodifica): MovimentoDecodificato[];
}

/** Log con la data ISO del blocco già risolta. */
export type LogDatato = LogEvm & { istante: string };

export interface DecodificatoreEvm {
  readonly piattaforma: Piattaforma;
  readonly chain: 'polygon' | 'base';
  /** Filtri eth_getLogs che servono per il wallet. I filtri senza indirizzi vanno scartati. */
  filtri(ctx: ContestoDecodifica): FiltroLog[];
  decodifica(log: readonly LogDatato[], ctx: ContestoDecodifica): MovimentoDecodificato[];
}

export type Decodificatore = DecodificatoreSolana | DecodificatoreEvm;

/** Chiave univoca di un movimento, come nel database: (chain, tx, indice_evento, wallet). */
export const chiaveMovimento = (m: Pick<Movimento, 'chain' | 'tx' | 'indiceEvento' | 'wallet'>): string =>
  `${m.chain}|${m.tx}|${m.indiceEvento}|${m.wallet}`;

/** Simbolo salvato in `movimenti.token`: gli importi sono sempre in micro-USDC. */
export const TOKEN_USDC = 'USDC';
