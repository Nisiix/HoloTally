/**
 * Collector Crypt su Solana.
 * - Acquisto pack: USDC dal wallet a un indirizzo `raccolta` (wallet del `team` esclusi).
 * - Buyback: USDC da `raccolta` al wallet; conta solo se il wallet ha anche acquisti di pack
 *   (condizione verificata da `applicaCondizioni`, che conosce lo storico).
 * - Carte: NFT in entrata e in uscita nelle transazioni che coinvolgono indirizzi del registro.
 */
import type { Registro } from '../registro.ts';
import type { TransazioneSolana } from '../rpc/tipi-solana.ts';
import type { ContestoDecodifica, DecodificatoreSolana, MovimentoDecodificato } from './tipi.ts';
import { chiaviConti, dataTransazione, eRiuscita, trasferimentiToken, type TrasferimentoToken } from './solana-comune.ts';
import { creaMovimento, microUsdc } from './movimento.ts';

const P = 'collector_crypt' as const;

export const eNft = (t: TrasferimentoToken): boolean => t.decimali === 0 && t.importo === 1n;

/** true se tra i conti della transazione c'è un indirizzo della piattaforma valido in quella data. */
export function coinvolgePiattaforma(tx: TransazioneSolana, registro: Registro, piattaforma: string, data: string): boolean {
  return chiaviConti(tx).some((k) => registro.ruoliDi(k, 'solana', data).some((v) => v.piattaforma === piattaforma));
}

export const collectorCryptSolana: DecodificatoreSolana = {
  piattaforma: P,
  chain: 'solana',

  decodifica(tx: TransazioneSolana, ctx: ContestoDecodifica): MovimentoDecodificato[] {
    if (!eRiuscita(tx)) return [];
    const { wallet, registro } = ctx;
    const data = dataTransazione(tx);
    if (registro.ha(wallet, { piattaforma: P, chain: 'solana', ruolo: 'team', data })) return [];
    const eRaccolta = (x: string | null) => x !== null && registro.ha(x, { piattaforma: P, chain: 'solana', ruolo: 'raccolta', data });
    const token = registro.indirizzi({ piattaforma: P, chain: 'solana', ruolo: 'token_pagamento', data });
    const base = { chain: 'solana' as const, tx: tx.transaction.signatures[0]!, data, wallet, piattaforma: P };
    const movimenti: MovimentoDecodificato[] = [];
    let coinvolge: boolean | null = null;

    for (const t of trasferimentiToken(tx)) {
      if (token.includes(t.mint)) {
        const acquisto = t.da === wallet && eRaccolta(t.a);
        const buyback = t.a === wallet && eRaccolta(t.da);
        if (!acquisto && !buyback) continue;
        const importo = microUsdc(t.importo, t.decimali);
        if (importo === null) {
          ctx.opzioni?.segnala?.('importo_non_valido');
          continue;
        }
        movimenti.push(
          acquisto
            ? creaMovimento({ ...base, indiceEvento: t.indice, tipo: 'acquisto_pack', importoMicro: importo, controparte: t.a })
            : creaMovimento({ ...base, indiceEvento: t.indice, tipo: 'buyback', importoMicro: importo, controparte: t.da, condizione: 'richiede_acquisti_pack' }),
        );
      } else if (eNft(t) && (t.da === wallet) !== (t.a === wallet)) {
        coinvolge ??= coinvolgePiattaforma(tx, registro, P, data);
        if (!coinvolge) continue;
        const uscita = t.da === wallet;
        movimenti.push(creaMovimento({
          ...base, indiceEvento: t.indice, tipo: uscita ? 'trasferimento_out' : 'trasferimento_in', importoMicro: 0,
          cartaRif: t.mint, controparte: uscita ? t.a : t.da,
        }));
      }
    }
    return movimenti;
  },
};
