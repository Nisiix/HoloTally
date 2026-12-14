/**
 * Beezie su Base.
 * - Claw machine: indirizzi con ruolo `distributore`, scoperti da ClawMachineCreated sulla `factory`
 *   (vedi scoperta.ts). Played(user, amount), entrambi indicizzati = acquisto; importo assunto in
 *   micro-USDC, da verificare in Fase 0.
 * - Buyback (swap-back) tramite l'`operatore` BidRouter, finanziato dai wallet `interno`: si
 *   ricostruisce come USDC da uno di questi indirizzi al wallet. DA VALIDARE in Fase 0: spento di
 *   default (opzione `beezieBaseBuyback`).
 */
import { creaMovimento, microUsdc } from './movimento.ts';
import { EVENTI, filtriValidi, indirizzoTopic, inOrdine, numeroLog, parole, topicIndirizzo, uintTopic } from './evm-comune.ts';
import type { FiltroLog } from '../rpc/tipi-evm.ts';
import type { ContestoDecodifica, DecodificatoreEvm, LogDatato, MovimentoDecodificato } from './tipi.ts';

const P = 'beezie' as const;
const CHAIN = 'base' as const;
const RUOLI_PAGATORI = ['interno', 'operatore'] as const;

export const beezieBase: DecodificatoreEvm = {
  piattaforma: P,
  chain: CHAIN,

  filtri(ctx: ContestoDecodifica) {
    const r = ctx.registro;
    const w = topicIndirizzo(ctx.wallet);
    const filtri: FiltroLog[] = [{ indirizzi: r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'distributore' }), topics: [EVENTI.played, w] }];
    if (ctx.opzioni?.beezieBaseBuyback) {
      filtri.push({
        indirizzi: r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: 'token_pagamento' }),
        topics: [EVENTI.transfer, r.indirizzi({ piattaforma: P, chain: CHAIN, ruolo: RUOLI_PAGATORI }).map(topicIndirizzo), w],
      });
    }
    return filtriValidi(filtri);
  },

  decodifica(log: readonly LogDatato[], ctx: ContestoDecodifica): MovimentoDecodificato[] {
    const { registro: r, wallet } = ctx;
    const movimenti: MovimentoDecodificato[] = [];
    for (const l of inOrdine(log)) {
      const data = l.istante;
      const emittente = l.address.toLowerCase();
      const base = { chain: CHAIN, tx: l.transactionHash.toLowerCase(), indiceEvento: numeroLog(l), data, wallet, piattaforma: P };
      if (l.topics[0] === EVENTI.played) {
        if (indirizzoTopic(l, 1) !== wallet) continue;
        if (!r.ha(emittente, { piattaforma: P, chain: CHAIN, ruolo: 'distributore', data })) continue;
        const grezzo = uintTopic(l, 2);
        const importo = grezzo === null ? null : microUsdc(grezzo);
        if (importo === null) continue;
        movimenti.push(creaMovimento({ ...base, tipo: 'acquisto_pack', importoMicro: importo, controparte: emittente }));
      } else if (l.topics[0] === EVENTI.transfer && ctx.opzioni?.beezieBaseBuyback) {
        const mittente = indirizzoTopic(l, 1);
        if (!mittente || indirizzoTopic(l, 2) !== wallet) continue;
        if (!r.ha(emittente, { piattaforma: P, chain: CHAIN, ruolo: 'token_pagamento', data })) continue;
        if (!r.ha(mittente, { piattaforma: P, chain: CHAIN, ruolo: RUOLI_PAGATORI, data })) continue;
        const [grezzo] = parole(l);
        const importo = grezzo === undefined ? null : microUsdc(grezzo);
        if (importo === null) continue;
        movimenti.push(creaMovimento({ ...base, tipo: 'buyback', importoMicro: importo, controparte: mittente }));
      }
    }
    return movimenti;
  },
};
