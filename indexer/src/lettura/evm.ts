/**
 * Lettura di un wallet EVM (Polygon o Base) in un intervallo di blocchi: raccoglie i filtri di
 * tutte le strategie della chain, legge i log, risolve la data dei blocchi e decodifica.
 * Nessuna scrittura. Solo `fetch` (usata anche dall'anteprima del Worker).
 */
import { normalizzaIndirizzo } from '@holotally/core';
import type { Registro } from '../registro.ts';
import type { ClientEvm } from '../rpc/evm.ts';
import { decodificatoriEvm } from '../decodificatori/index.ts';
import type { LogDatato, MovimentoDecodificato, OpzioniDecodifica } from '../decodificatori/tipi.ts';
import type { LogEvm } from '../rpc/tipi-evm.ts';

export interface ParametriLetturaEvm {
  client: ClientEvm;
  chain: 'polygon' | 'base';
  wallet: string;
  registro: Registro;
  daBlocco: number;
  aBlocco: number;
  opzioni?: OpzioniDecodifica;
}

export interface RisultatoLetturaEvm {
  movimenti: MovimentoDecodificato[];
  log: number;
}

async function datati(client: ClientEvm, log: readonly LogEvm[]): Promise<LogDatato[]> {
  return Promise.all(
    log.map(async (l) => ({
      ...l,
      istante: l.blockTimestamp
        ? new Date(Number(l.blockTimestamp) * 1000).toISOString()
        : await client.dataBlocco(Number(l.blockNumber)),
    })),
  );
}

export async function leggiEvm(p: ParametriLetturaEvm): Promise<RisultatoLetturaEvm> {
  if (p.aBlocco < p.daBlocco) return { movimenti: [], log: 0 };
  const ctx = { wallet: normalizzaIndirizzo(p.wallet), registro: p.registro, ...(p.opzioni ? { opzioni: p.opzioni } : {}) };
  const movimenti: MovimentoDecodificato[] = [];
  let totaleLog = 0;
  for (const d of decodificatoriEvm(p.chain, p.registro)) {
    const unici = new Map<string, LogEvm>();
    for (const filtro of d.filtri(ctx)) {
      for (const l of await p.client.log(filtro, p.daBlocco, p.aBlocco)) unici.set(`${l.transactionHash}|${l.logIndex}`, l);
    }
    totaleLog += unici.size;
    movimenti.push(...d.decodifica(await datati(p.client, [...unici.values()]), ctx));
  }
  return { movimenti, log: totaleLog };
}
