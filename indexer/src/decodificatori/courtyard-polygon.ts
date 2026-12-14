/**
 * Courtyard su Polygon.
 * - TokenPurchasedAndMinted(mintedTo, token, tokenId, paymentToken, paymentAmount) sui `minter`
 *   (scoperti con listMinterRoleMembers sul `registro`) = acquisto pack.
 * - Lo stesso evento sul contratto `canale_carta` = acquisto pagato con carta (Stripe): importo
 *   stimato al prezzo del pack se noto, altrimenti 0, sempre con `stimato: true`.
 *   TODO(Fase 3): collegare il prezzo del pack (regole_pack) al contratto o alla carta coniata.
 * - In alternativa, USDC dal wallet a un indirizzo `raccolta`, se nella stessa transazione non c'è
 *   già un TokenPurchasedAndMinted per il wallet (così non si conta due volte).
 * - TradeExecuted(bidder, asker, tokenId, token, amount, signature, fee) sugli `operatore`:
 *   buyback se il bidder ha ruolo `buyback`; altrimenti vendita (asker) o acquisto sul mercato (bidder).
 *   Si registra l'importo lordo (amount): chi paga la commissione va verificato in Fase 0.
 */
import type { Registro } from '../registro.ts';
import { rifCartaEvm } from '../carte-rif.ts';
import { creaMovimento, microUsdc } from './movimento.ts';
import {
  EVENTI, filtriValidi, indirizzoTopic, inOrdine, numeroLog, parolaComeIndirizzo, parole, topicIndirizzo, uintTopic,
} from './evm-comune.ts';
import type { ContestoDecodifica, DecodificatoreEvm, LogDatato, MovimentoDecodificato } from './tipi.ts';

const P = 'courtyard' as const;
const CHAIN = 'polygon' as const;

function eToken(registro: Registro, indirizzo: string, data: string): boolean {
  return registro.ha(indirizzo, { piattaforma: P, chain: CHAIN, ruolo: 'token_pagamento', data });
}

export const courtyardPolygon: DecodificatoreEvm = {
  piattaforma: P,
  chain: CHAIN,

  filtri(ctx: ContestoDecodifica) {
    const r = ctx.registro;
    const w = topicIndirizzo(ctx.wallet);
    const minter = r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: ['minter', 'canale_carta'] });
    const operatori = r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'operatore' });
    return filtriValidi([
      { indirizzi: [...minter, ...operatori], topics: [[EVENTI.tokenPurchasedAndMinted, EVENTI.tradeExecuted], w] },
      { indirizzi: operatori, topics: [EVENTI.tradeExecuted, null, w] },
      {
        indirizzi: r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'token_pagamento' }),
        topics: [EVENTI.transfer, w, r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'raccolta' }).map(topicIndirizzo)],
      },
    ]);
  },

  decodifica(log: readonly LogDatato[], ctx: ContestoDecodifica): MovimentoDecodificato[] {
    const { registro: r, wallet } = ctx;
    const ordinati = inOrdine(log);
    const conAcquistoEvento = new Set(
      ordinati
        .filter((l) => l.topics[0] === EVENTI.tokenPurchasedAndMinted && indirizzoTopic(l, 1) === wallet)
        .map((l) => l.transactionHash.toLowerCase()),
    );
    const registriNft = r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'registro' });
    const registroNft = registriNft.length === 1 ? registriNft[0]! : null;
    const movimenti: MovimentoDecodificato[] = [];

    for (const l of ordinati) {
      const data = l.istante;
      const emittente = l.address.toLowerCase();
      const base = { chain: CHAIN, tx: l.transactionHash.toLowerCase(), indiceEvento: numeroLog(l), data, wallet, piattaforma: P };
      const evento = l.topics[0];

      if (evento === EVENTI.tokenPurchasedAndMinted && indirizzoTopic(l, 1) === wallet) {
        const [contratto, tokenId, tokenPagamento, importoGrezzo] = parole(l);
        if (contratto === undefined || tokenId === undefined || tokenPagamento === undefined || importoGrezzo === undefined) continue;
        const cartaRif = rifCartaEvm(parolaComeIndirizzo(contratto), tokenId);
        if (r.ha(emittente, { piattaforma: P, chain: CHAIN, ruolo: 'canale_carta', data })) {
          const prezzo = ctx.opzioni?.prezzoPack?.({ piattaforma: P, chain: CHAIN, contratto: emittente, data }) ?? null;
          if (prezzo === null) ctx.opzioni?.segnala?.('stima_carta_non_disponibile');
          movimenti.push(creaMovimento({ ...base, tipo: 'acquisto_pack', importoMicro: prezzo ?? 0, stimato: true, cartaRif, controparte: emittente }));
        } else if (r.ha(emittente, { piattaforma: P, chain: CHAIN, ruolo: 'minter', data })) {
          if (!eToken(r, parolaComeIndirizzo(tokenPagamento), data)) {
            ctx.opzioni?.segnala?.('token_non_registrato');
            continue;
          }
          const importo = microUsdc(importoGrezzo);
          if (importo === null) continue;
          movimenti.push(creaMovimento({ ...base, tipo: 'acquisto_pack', importoMicro: importo, cartaRif, controparte: emittente }));
        }
      } else if (evento === EVENTI.transfer && eToken(r, emittente, data)) {
        const destinatario = indirizzoTopic(l, 2);
        if (indirizzoTopic(l, 1) !== wallet || !destinatario) continue;
        if (!r.ha(destinatario, { piattaforma: P, chain: CHAIN, ruolo: 'raccolta', data })) continue;
        if (conAcquistoEvento.has(base.tx)) continue;
        const [importoGrezzo] = parole(l);
        const importo = importoGrezzo === undefined ? null : microUsdc(importoGrezzo);
        if (importo === null) continue;
        movimenti.push(creaMovimento({ ...base, tipo: 'acquisto_pack', importoMicro: importo, controparte: destinatario }));
      } else if (evento === EVENTI.tradeExecuted && r.ha(emittente, { piattaforma: P, chain: CHAIN, ruolo: 'operatore', data })) {
        const bidder = indirizzoTopic(l, 1);
        const asker = indirizzoTopic(l, 2);
        const tokenId = uintTopic(l, 3);
        const [token, importoGrezzo] = parole(l);
        if (!bidder || !asker || token === undefined || importoGrezzo === undefined) continue;
        if (bidder !== wallet && asker !== wallet) continue;
        if (!eToken(r, parolaComeIndirizzo(token), data)) {
          ctx.opzioni?.segnala?.('token_non_registrato');
          continue;
        }
        const importo = microUsdc(importoGrezzo);
        if (importo === null) continue;
        const cartaRif = registroNft && tokenId !== null ? rifCartaEvm(registroNft, tokenId) : null;
        const tipo = asker === wallet
          ? r.ha(bidder, { piattaforma: P, chain: CHAIN, ruolo: 'buyback', data }) ? 'buyback' : 'vendita'
          : 'acquisto_mercato';
        movimenti.push(creaMovimento({ ...base, tipo, importoMicro: importo, cartaRif, controparte: asker === wallet ? bidder : asker }));
      }
    }
    return movimenti;
  },
};
