/**
 * Lettura di un wallet Solana: firme del wallet e dei suoi conti USDC (i pagamenti in entrata
 * toccano solo il conto token, non il wallet), transazioni in jsonParsed, decodifica con tutte le
 * strategie Solana scelte dal registro. Nessuna scrittura: restituisce movimenti e nuovo cursore.
 * Solo `fetch` (usata anche dall'anteprima del Worker).
 */
import type { Registro } from '../registro.ts';
import type { ClientSolana } from '../rpc/solana.ts';
import type { InfoFirma } from '../rpc/tipi-solana.ts';
import { decodificatoriSolana } from '../decodificatori/index.ts';
import type { MovimentoDecodificato, OpzioniDecodifica } from '../decodificatori/tipi.ts';
import type { CursoreSolana, StatoConto } from './cursori.ts';

export interface ParametriLetturaSolana {
  client: ClientSolana;
  wallet: string;
  registro: Registro;
  cursore: CursoreSolana | null;
  /** Pagine di storico per lettura (lo storico lungo si completa in più letture). */
  massimoPagineStorico?: number;
  perPagina?: number;
  opzioni?: OpzioniDecodifica;
}

export interface RisultatoLetturaSolana {
  movimenti: MovimentoDecodificato[];
  cursore: CursoreSolana;
  storicoCompleto: boolean;
  transazioni: number;
}

async function contiDaLeggere(p: ParametriLetturaSolana): Promise<string[]> {
  const mint = p.registro.indirizzi({ chain: 'solana', ruolo: 'token_pagamento' });
  const conti = await Promise.all(mint.map((m) => p.client.contiToken(p.wallet, m)));
  return [...new Set([p.wallet, ...conti.flat()])];
}

async function nuoveFirme(p: ParametriLetturaSolana, conto: string, stato: StatoConto): Promise<{ firme: InfoFirma[]; stato: StatoConto }> {
  const firme: InfoFirma[] = [];
  const nuovo = { ...stato };
  const perPagina = p.perPagina ?? 1000;
  if (stato.recente || stato.completo) {
    const r = await p.client.firme(conto, { ...(stato.recente ? { until: stato.recente } : {}), perPagina });
    firme.push(...r.firme);
    if (r.firme[0]) nuovo.recente = r.firme[0].signature;
  }
  if (!stato.completo) {
    const r = await p.client.firme(conto, {
      ...(stato.storicoDa ? { before: stato.storicoDa } : {}),
      perPagina,
      massimoPagine: p.massimoPagineStorico ?? 5,
    });
    firme.push(...r.firme);
    if (!nuovo.recente && r.firme[0]) nuovo.recente = r.firme[0].signature;
    const piuVecchia = r.firme.at(-1);
    if (piuVecchia) nuovo.storicoDa = piuVecchia.signature;
    nuovo.completo = r.completo;
  }
  return { firme, stato: nuovo };
}

export async function leggiSolana(p: ParametriLetturaSolana): Promise<RisultatoLetturaSolana> {
  const precedente = p.cursore?.conti ?? {};
  const cursore: CursoreSolana = { conti: { ...precedente } };
  const firme = new Map<string, InfoFirma>();
  for (const conto of await contiDaLeggere(p)) {
    const stato = precedente[conto] ?? { recente: null, storicoDa: null, completo: false };
    const r = await nuoveFirme(p, conto, stato);
    cursore.conti[conto] = r.stato;
    for (const f of r.firme) if (f.err === null || f.err === undefined) firme.set(f.signature, f);
  }

  const transazioni = await Promise.all(
    [...firme.keys()].map(async (firma) => {
      const tx = await p.client.transazione(firma);
      // Una transazione finalizzata deve esistere: se manca si fallisce e il cursore non avanza.
      if (!tx) throw new Error('Transazione non disponibile sul nodo');
      return tx;
    }),
  );

  const strategie = decodificatoriSolana(p.registro);
  const ctx = { wallet: p.wallet, registro: p.registro, ...(p.opzioni ? { opzioni: p.opzioni } : {}) };
  const movimenti = transazioni.flatMap((tx) => strategie.flatMap((d) => d.decodifica(tx, ctx)));
  return {
    movimenti,
    cursore,
    storicoCompleto: Object.values(cursore.conti).every((c) => c.completo),
    transazioni: transazioni.length,
  };
}
