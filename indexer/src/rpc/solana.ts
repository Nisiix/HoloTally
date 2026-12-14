/** Client JSON-RPC di Solana: firme paginate, transazioni jsonParsed, conti token e asset DAS. */
import { TrasportoJsonRpc, type OpzioniTrasporto } from './trasporto.ts';
import type { AssetDas, InfoFirma, TransazioneSolana } from './tipi-solana.ts';

export interface OpzioniFirme {
  /** Firma più recente già letta: la paginazione si ferma lì (esclusa). */
  until?: string;
  /** Riparte da questa firma verso il passato (esclusa). */
  before?: string;
  /** Firme per pagina, massimo 1000. */
  perPagina?: number;
  massimoPagine?: number;
}

export interface RisultatoFirme {
  /** Dalla più recente alla più vecchia. */
  firme: InfoFirma[];
  /** true se si è arrivati alla fine (o a `until`) entro il massimo di pagine. */
  completo: boolean;
}

const COMMITMENT = 'finalized';

export class ClientSolana {
  readonly #rpc: TrasportoJsonRpc;

  constructor(opzioni: OpzioniTrasporto) {
    this.#rpc = new TrasportoJsonRpc(opzioni);
  }

  async firme(indirizzo: string, o: OpzioniFirme): Promise<RisultatoFirme> {
    const perPagina = Math.min(o.perPagina ?? 1000, 1000);
    const massimoPagine = o.massimoPagine ?? Number.POSITIVE_INFINITY;
    const firme: InfoFirma[] = [];
    let before = o.before;
    for (let pagina = 0; pagina < massimoPagine; pagina++) {
      const config: Record<string, unknown> = { limit: perPagina, commitment: COMMITMENT };
      if (before) config.before = before;
      if (o.until) config.until = o.until;
      const lotto = await this.#rpc.chiama<InfoFirma[]>('getSignaturesForAddress', [indirizzo, config]);
      firme.push(...lotto);
      if (lotto.length < perPagina) return { firme, completo: true };
      before = lotto[lotto.length - 1]!.signature;
    }
    return { firme, completo: false };
  }

  transazione(firma: string): Promise<TransazioneSolana | null> {
    return this.#rpc.chiama<TransazioneSolana | null>('getTransaction', [
      firma,
      { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: COMMITMENT },
    ]);
  }

  async contiToken(proprietario: string, mint: string): Promise<string[]> {
    const r = await this.#rpc.chiama<{ value: Array<{ pubkey: string }> }>('getTokenAccountsByOwner', [
      proprietario,
      { mint },
      { encoding: 'jsonParsed', commitment: COMMITMENT },
    ]);
    return r.value.map((v) => v.pubkey);
  }

  /** Metodo DAS (Digital Asset Standard): disponibile solo su alcuni provider, ad esempio Helius. */
  asset(id: string): Promise<AssetDas | null> {
    return this.#rpc.chiama<AssetDas | null>('getAsset', { id });
  }
}
