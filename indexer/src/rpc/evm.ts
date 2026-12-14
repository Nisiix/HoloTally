/**
 * Client JSON-RPC EVM (Polygon, Base): numero di blocco, eth_getLogs a finestre con dimensione
 * adattiva, eth_call minimo (tokenURI e list*RoleMembers) e data dei blocchi.
 */
import { TrasportoJsonRpc, ErroreRpc, type OpzioniTrasporto } from './trasporto.ts';
import { codificaUint256, decodificaArrayIndirizzi, decodificaStringa, selettore } from './abi.ts';
import type { FiltroLog, LogEvm } from './tipi-evm.ts';

export interface OpzioniClientEvm extends OpzioniTrasporto {
  /** Finestra iniziale di blocchi per eth_getLogs. */
  passoLog?: number;
  passoMassimo?: number;
}

/** Messaggi con cui i provider rifiutano una finestra troppo ampia o troppi risultati. */
const FINESTRA_TROPPO_AMPIA =
  /block range|range (is )?too (large|wide|big)|exceed(s|ed)? (the )?max(imum)? (block )?range|query returned more than|too many (results|logs)|response size|limited to a \d+ block range|more than \d+ results/i;

export const eFinestraTroppoAmpia = (e: unknown): boolean =>
  e instanceof ErroreRpc && FINESTRA_TROPPO_AMPIA.test(e.message);

const hex = (n: number) => `0x${n.toString(16)}`;

export class ClientEvm {
  readonly #rpc: TrasportoJsonRpc;
  readonly #passoMassimo: number;
  #passo: number;
  readonly #dateBlocchi = new Map<number, string>();

  constructor(o: OpzioniClientEvm) {
    this.#rpc = new TrasportoJsonRpc(o);
    this.#passo = o.passoLog ?? 2_000;
    this.#passoMassimo = o.passoMassimo ?? 50_000;
  }

  async numeroBlocco(): Promise<number> {
    return Number(await this.#rpc.chiama<string>('eth_blockNumber', []));
  }

  /** Tutti i log del filtro tra `da` e `a` inclusi. La finestra si adatta ai limiti del nodo. */
  async log(filtro: FiltroLog, da: number, a: number): Promise<LogEvm[]> {
    const risultato: LogEvm[] = [];
    let inizio = da;
    while (inizio <= a) {
      const fine = Math.min(a, inizio + this.#passo - 1);
      try {
        const lotto = await this.#rpc.chiama<LogEvm[]>('eth_getLogs', [
          { address: filtro.indirizzi, topics: filtro.topics, fromBlock: hex(inizio), toBlock: hex(fine) },
        ]);
        risultato.push(...lotto.filter((l) => !l.removed));
        inizio = fine + 1;
        this.#passo = Math.min(this.#passoMassimo, this.#passo * 2);
      } catch (e) {
        if (!eFinestraTroppoAmpia(e) || this.#passo === 1) throw e;
        this.#passo = Math.max(1, Math.floor((fine - inizio + 1) / 2));
      }
    }
    return risultato;
  }

  chiamata(contratto: string, dati: string): Promise<string> {
    return this.#rpc.chiama<string>('eth_call', [{ to: contratto, data: dati }, 'latest']);
  }

  async tokenUri(contratto: string, tokenId: bigint): Promise<string> {
    return decodificaStringa(await this.chiamata(contratto, selettore('tokenURI(uint256)') + codificaUint256(tokenId)));
  }

  /** Funzioni senza argomenti che restituiscono address[] (ad esempio listMinterRoleMembers). */
  async membriRuolo(contratto: string, funzione: string): Promise<string[]> {
    if (!/^[A-Za-z0-9_]+$/.test(funzione)) throw new RangeError('Nome di funzione non valido');
    return decodificaArrayIndirizzi(await this.chiamata(contratto, selettore(`${funzione}()`)));
  }

  async dataBlocco(numero: number): Promise<string> {
    const nota = this.#dateBlocchi.get(numero);
    if (nota) return nota;
    const blocco = await this.#rpc.chiama<{ timestamp: string } | null>('eth_getBlockByNumber', [hex(numero), false]);
    if (!blocco) throw new ErroreRpc('eth_getBlockByNumber: blocco non trovato');
    const data = new Date(Number(blocco.timestamp) * 1000).toISOString();
    this.#dateBlocchi.set(numero, data);
    return data;
  }
}
