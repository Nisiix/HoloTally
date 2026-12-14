/**
 * Collector Crypt su Base: eventi dei contratti gacha (ruolo `raccolta`, chain base).
 * - Paid / PaidWithSignature(payer, token, amount, memo) = acquisto pack del payer.
 * - SoldBack(seller, tokenId, amount, nonce) = buyback al seller.
 * Il token di pagamento deve essere nel registro come `token_pagamento` (USDC su Base: da
 * aggiungere in Fase 0). SoldBack non indica il token: si assume USDC, da verificare.
 */
import { creaMovimento, microUsdc } from './movimento.ts';
import { EVENTI, filtriValidi, indirizzoTopic, inOrdine, numeroLog, parole, topicIndirizzo } from './evm-comune.ts';
import type { ContestoDecodifica, DecodificatoreEvm, LogDatato, MovimentoDecodificato } from './tipi.ts';

const P = 'collector_crypt' as const;
const CHAIN = 'base' as const;

export const collectorCryptBase: DecodificatoreEvm = {
  piattaforma: P,
  chain: CHAIN,

  filtri(ctx: ContestoDecodifica) {
    return filtriValidi([{
      indirizzi: ctx.registro.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'raccolta' }),
      topics: [[EVENTI.paid, EVENTI.paidWithSignature, EVENTI.soldBack], topicIndirizzo(ctx.wallet)],
    }]);
  },

  decodifica(log: readonly LogDatato[], ctx: ContestoDecodifica): MovimentoDecodificato[] {
    const { registro, wallet } = ctx;
    const movimenti: MovimentoDecodificato[] = [];
    for (const l of inOrdine(log)) {
      const data = l.istante;
      if (!registro.ha(l.address, { piattaforma: P, chain: CHAIN, ruolo: 'raccolta', data })) continue;
      if (indirizzoTopic(l, 1) !== wallet) continue;
      if (registro.ha(wallet, { piattaforma: P, chain: CHAIN, ruolo: 'team', data })) continue;
      const base = { chain: CHAIN, tx: l.transactionHash.toLowerCase(), indiceEvento: numeroLog(l), data, wallet, piattaforma: P, controparte: l.address.toLowerCase() };
      const [importoGrezzo] = parole(l);
      if (importoGrezzo === undefined) continue;
      const evento = l.topics[0];
      if (evento === EVENTI.paid || evento === EVENTI.paidWithSignature) {
        const token = indirizzoTopic(l, 2);
        if (!token || !registro.ha(token, { piattaforma: P, chain: CHAIN, ruolo: 'token_pagamento', data })) {
          ctx.opzioni?.segnala?.('token_non_registrato');
          continue;
        }
        const importo = microUsdc(importoGrezzo);
        if (importo === null) continue;
        movimenti.push(creaMovimento({ ...base, tipo: 'acquisto_pack', importoMicro: importo }));
      } else if (evento === EVENTI.soldBack) {
        const importo = microUsdc(importoGrezzo);
        if (importo === null) continue;
        movimenti.push(creaMovimento({ ...base, tipo: 'buyback', importoMicro: importo }));
      }
    }
    return movimenti;
  },
};
