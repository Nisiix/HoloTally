/**
 * Anteprima senza accesso: lettura limitata di un indirizzo, senza salvare nulla.
 * Solana: ultime `limiteFirme` firme del wallet e dei suoi conti USDC. EVM: ultimi ~`giorniEvm`
 * giorni di blocchi su Polygon e Base. Compatibile con Deno: usata dall'anteprima (Edge Function e Worker).
 */
import { famigliaIndirizzo, normalizzaIndirizzo, type Chain, type IndirizzoPiattaforma, type Movimento } from '@holotally/core';
import { Registro } from './registro.ts';
import { ClientSolana } from './rpc/solana.ts';
import { ClientEvm } from './rpc/evm.ts';
import { leggiSolana } from './lettura/solana.ts';
import { leggiEvm } from './lettura/evm.ts';
import { applicaCondizioni } from './lettura/condizioni.ts';
import { CHAIN_EVM, PARAMETRI_EVM } from './lettura/parametri.ts';
import type { MovimentoDecodificato } from './decodificatori/tipi.ts';

export interface DipendenzeAnteprima {
  rpc: { solana?: string; polygon?: string; base?: string };
  registro: IndirizzoPiattaforma[];
  fetch?: typeof fetch;
  limiteFirme?: number;
  giorniEvm?: number;
  ora?: Date;
}

export interface RisultatoAnteprima {
  movimenti: Movimento[];
  /** true se la lettura non copre tutto lo storico o se una chain non ha risposto. */
  parziale: boolean;
  chainLette: Chain[];
  chainConErrori: Chain[];
}

const CHAIN_ORDINE: readonly Chain[] = ['solana', 'polygon', 'base'];
const OPZIONI_RETE = { timeoutMs: 15_000, tentativi: 3, attesaBaseMs: 300 } as const;

export async function leggiAnteprima(indirizzo: string, deps: DipendenzeAnteprima): Promise<RisultatoAnteprima> {
  const famiglia = famigliaIndirizzo(indirizzo);
  if (!famiglia) throw new RangeError('Indirizzo non valido');
  const wallet = normalizzaIndirizzo(indirizzo);
  const registro = new Registro(deps.registro);
  const rete = { ...OPZIONI_RETE, ...(deps.fetch ? { fetch: deps.fetch } : {}) };
  const decodificati: MovimentoDecodificato[] = [];
  const chainLette: Chain[] = [];
  const chainConErrori: Chain[] = [];
  let parziale = false;

  const leggi = async (chain: Chain, lettura: () => Promise<{ movimenti: MovimentoDecodificato[]; completa: boolean }>) => {
    try {
      const r = await lettura();
      decodificati.push(...r.movimenti);
      chainLette.push(chain);
      if (!r.completa) parziale = true;
    } catch {
      chainConErrori.push(chain);
      parziale = true;
    }
  };

  if (famiglia === 'solana' && deps.rpc.solana) {
    const client = new ClientSolana({ url: deps.rpc.solana, ...rete });
    await leggi('solana', async () => {
      const r = await leggiSolana({ client, wallet, registro, cursore: null, perPagina: deps.limiteFirme ?? 100, massimoPagineStorico: 1 });
      return { movimenti: r.movimenti, completa: r.storicoCompleto };
    });
  }
  if (famiglia === 'evm') {
    const giorni = deps.giorniEvm ?? 90;
    await Promise.all(CHAIN_EVM.map(async (chain) => {
      const url = deps.rpc[chain];
      if (!url) return;
      const client = new ClientEvm({ url, ...rete });
      await leggi(chain, async () => {
        const testa = await client.numeroBlocco();
        const blocchi = Math.ceil((giorni * 86_400) / PARAMETRI_EVM[chain].secondiPerBlocco);
        const r = await leggiEvm({ client, chain, wallet, registro, daBlocco: Math.max(0, testa - blocchi), aBlocco: testa });
        // Finestra limitata: non si può sapere se prima ci sono altri movimenti.
        return { movimenti: r.movimenti, completa: false };
      });
    }));
  }

  // La finestra EVM è stimata dal tempo medio dei blocchi: si rifinisce con la data reale.
  const limiteEvm = (deps.ora ?? new Date()).getTime() - (deps.giorniEvm ?? 90) * 86_400_000;
  const nellaFinestra = decodificati.filter((m) => m.chain === 'solana' || new Date(m.data).getTime() >= limiteEvm);
  // Nell'anteprima lo storico è solo il lotto letto: un buyback conta se nel lotto c'è un acquisto.
  const movimenti = await applicaCondizioni(nellaFinestra, () => false);
  movimenti.sort((a, b) => b.data.localeCompare(a.data) || a.tx.localeCompare(b.tx) || a.indiceEvento - b.indiceEvento);
  chainLette.sort((a, b) => CHAIN_ORDINE.indexOf(a) - CHAIN_ORDINE.indexOf(b));
  return { movimenti, parziale, chainLette, chainConErrori };
}
