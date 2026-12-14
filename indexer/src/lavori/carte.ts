/**
 * Lavoro `carte`: completa i metadati delle carte comparse nei movimenti (tabella `carte`).
 * Courtyard (Polygon): tokenURI → JSON → impronta. Solana: metodo DAS getAsset, se il provider
 * lo offre. Le altre combinazioni (es. Base) non sono ancora supportate: si segnano per non
 * rileggerle ogni giorno. I passaggi di proprietà si scrivono già insieme ai movimenti.
 */
import type { ClientEvm } from '../rpc/evm.ts';
import type { ClientSolana } from '../rpc/solana.ts';
import { ErroreRpc } from '../rpc/trasporto.ts';
import { Limitatore } from '../rpc/limitatore.ts';
import { scarica } from '../http.ts';
import type { Log } from '../log.ts';
import type { CartaDaAggiornare, DatiCarta, RepositoryCarte } from '../repository/tipi.ts';
import { datiDaAssetDas, datiDaMetadatiCourtyard } from '../carte/metadati.ts';
import { base64 } from '@scure/base';

export interface DipendenzeCarte {
  repo: RepositoryCarte;
  log: Log;
  clienti: { solana?: ClientSolana; polygon?: ClientEvm };
  fetch?: typeof fetch;
  ora?: () => Date;
  limite?: number;
  /** Giorni dopo cui i metadati si rileggono. */
  giorniValidita?: number;
}

const METODO_ASSENTE = -32601;
const NON_SUPPORTATA: DatiCarta = {
  nome: null, grader: null, voto: null, certificato: null, valoreDichiaratoMicro: null, metadati: { fonte: 'non_supportata' },
};

async function jsonDaUri(uri: string, fetchFn: typeof fetch | undefined): Promise<Record<string, unknown>> {
  const dati = /^data:application\/json(;base64)?,(.*)$/s.exec(uri);
  if (dati) {
    const testo = dati[1] ? new TextDecoder().decode(base64.decode(dati[2]!)) : decodeURIComponent(dati[2]!);
    return JSON.parse(testo) as Record<string, unknown>;
  }
  if (!uri.startsWith('https://')) throw new RangeError('URI dei metadati non supportato');
  return scarica<Record<string, unknown>>(uri, { ...(fetchFn ? { fetch: fetchFn } : {}), tentativi: 2 });
}

export async function aggiornaCarte(d: DipendenzeCarte): Promise<{ aggiornate: number; nonSupportate: number; errori: number }> {
  const ora = (d.ora ?? (() => new Date()))();
  const primaDi = new Date(ora.getTime() - (d.giorniValidita ?? 30) * 86_400_000);
  const carte = await d.repo.carteDaAggiornare(d.limite ?? 200, primaDi);
  const r = { aggiornate: 0, nonSupportate: 0, errori: 0 };
  let dasDisponibile = true;
  const solanaSerie = new Limitatore(1);
  const limitatore = new Limitatore(4);

  const leggi = async (c: CartaDaAggiornare): Promise<DatiCarta | null> => {
    if (c.chain === 'polygon' && c.piattaforma === 'courtyard' && d.clienti.polygon) {
      return datiDaMetadatiCourtyard(await jsonDaUri(await d.clienti.polygon.tokenUri(c.contratto, BigInt(c.tokenId)), d.fetch));
    }
    if (c.chain === 'solana' && d.clienti.solana) {
      // In serie: al primo "metodo assente" si smette di chiedere.
      return solanaSerie.esegui(async () => {
        if (!dasDisponibile) return null;
        try {
          const asset = await d.clienti.solana!.asset(c.contratto);
          return asset ? datiDaAssetDas(asset) : null;
        } catch (e) {
          if (e instanceof ErroreRpc && e.codice === METODO_ASSENTE) {
            dasDisponibile = false;
            d.log.warn('das_non_disponibile', {});
            return null;
          }
          throw e;
        }
      });
    }
    if (c.chain === 'polygon' || c.chain === 'solana') return null; // client non configurato: si riprova
    return NON_SUPPORTATA;
  };

  await Promise.all(carte.map((c) => limitatore.esegui(async () => {
    try {
      const dati = await leggi(c);
      if (dati === null) return;
      await d.repo.aggiornaCarta(c.id, dati, ora);
      if (dati === NON_SUPPORTATA) r.nonSupportate++;
      else r.aggiornate++;
    } catch (e) {
      r.errori++;
      d.log.errore('metadati_non_letti', e, { chain: c.chain, carta: c.id });
    }
  })));
  d.log.info('fine', { ...r, inCoda: carte.length });
  return r;
}
