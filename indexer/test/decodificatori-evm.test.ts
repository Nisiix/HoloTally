import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { Registro } from '../src/registro.ts';
import { collectorCryptBase } from '../src/decodificatori/collector-crypt-base.ts';
import { courtyardPolygon } from '../src/decodificatori/courtyard-polygon.ts';
import { beezieBase } from '../src/decodificatori/beezie-base.ts';
import { EVENTI } from '../src/decodificatori/evm-comune.ts';
import {
  chiaveMovimento, type ContestoDecodifica, type DecodificatoreEvm, type LogDatato, type OpzioniDecodifica,
} from '../src/decodificatori/tipi.ts';
import { topicEvento, topicIndirizzo } from '../src/rpc/abi.ts';
import type { LogEvm } from '../src/rpc/tipi-evm.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { leggiFixture } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const registro = new Registro(leggiFixture<IndirizzoPiattaforma[]>('registro.json'));
const ctx = (opzioni: OpzioniDecodifica = {}, wallet = A.utenteEvm!): ContestoDecodifica => ({ wallet, registro, opzioni });
const datati = (nome: string): LogDatato[] =>
  leggiFixture<LogEvm[]>(`evm/${nome}.json`).map((l) => ({
    ...l, istante: l.blockTimestamp ? new Date(Number(l.blockTimestamp) * 1000).toISOString() : '2026-12-01T09:00:00.000Z',
  }));

async function verificaNonDuplicazione(d: DecodificatoreEvm, log: LogDatato[], o: OpzioniDecodifica = {}) {
  const prima = d.decodifica(log, ctx(o));
  const seconda = d.decodifica([...log].reverse(), ctx(o));
  expect(new Set(seconda.map(chiaveMovimento))).toEqual(new Set(prima.map(chiaveMovimento)));
  expect(new Set(prima.map(chiaveMovimento)).size).toBe(prima.length);
  const repo = new RepositoryMemoria();
  await repo.salvaMovimenti(prima);
  await repo.salvaMovimenti(seconda);
  expect(repo.movimenti).toHaveLength(prima.length);
}

describe('topic degli eventi', () => {
  it('sono calcolati dalla firma con keccak256', () => {
    expect(EVENTI.transfer).toBe('0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef');
    expect(EVENTI.paid).toBe(topicEvento('Paid(address,address,uint256,string)'));
    expect(EVENTI.tradeExecuted).toBe(topicEvento('TradeExecuted(address,address,uint256,address,uint256,bytes,uint256)'));
  });
});

describe('Collector Crypt · Base', () => {
  const d = collectorCryptBase;

  it('chiede i log dei contratti di raccolta con il wallet come primo argomento indicizzato', () => {
    expect(d.filtri(ctx())).toEqual([{
      indirizzi: [A.ccGacha],
      topics: [[EVENTI.paid, EVENTI.paidWithSignature, EVENTI.soldBack], topicIndirizzo(A.utenteEvm!)],
    }]);
  });

  it('Paid e PaidWithSignature = acquisto; SoldBack = buyback; token non registrato scartato', () => {
    const segnalati: string[] = [];
    const m = d.decodifica(datati('cc-base'), ctx({ segnala: (x) => segnalati.push(x) }));
    expect(m.map((x) => [x.tipo, x.importoMicro])).toEqual([
      ['acquisto_pack', 25_000_000], ['acquisto_pack', 50_000_000], ['buyback', 21_000_000],
    ]);
    expect(m[0]).toMatchObject({ chain: 'base', indiceEvento: 3, controparte: A.ccGacha, stimato: false, wallet: A.utenteEvm });
    expect(m[2]!.condizione).toBeUndefined();
    expect(segnalati).toEqual(['token_non_registrato']);
  });

  it('non produce nulla per un wallet del team', () => {
    const conTeam = new Registro([...registro.voci, { ...registro.voci[0]!, chain: 'base', indirizzo: A.utenteEvm!, ruolo: 'team' }]);
    expect(d.decodifica(datati('cc-base'), { wallet: A.utenteEvm!, registro: conTeam })).toEqual([]);
  });

  it('non duplica', async () => {
    await verificaNonDuplicazione(d, datati('cc-base'));
  });
});

describe('Courtyard · Polygon', () => {
  const d = courtyardPolygon;
  const W = topicIndirizzo(A.utenteEvm!);

  it('chiede minter e operatori, le vendite come asker e gli USDC verso la raccolta', () => {
    expect(d.filtri(ctx())).toEqual([
      { indirizzi: [A.cyMinter, A.cyCanaleCarta, A.cyOperatore], topics: [[EVENTI.tokenPurchasedAndMinted, EVENTI.tradeExecuted], W] },
      { indirizzi: [A.cyOperatore], topics: [EVENTI.tradeExecuted, null, W] },
      { indirizzi: [A.usdcPolygon], topics: [EVENTI.transfer, W, [topicIndirizzo(A.cyRaccolta!)]] },
    ]);
  });

  it('decodifica acquisti, canale carta stimato, buyback, vendita e acquisto sul mercato', () => {
    const m = d.decodifica(datati('courtyard-polygon'), ctx());
    expect(m.map((x) => [x.tipo, x.importoMicro, x.stimato])).toEqual([
      ['acquisto_pack', 30_000_000, false],
      ['acquisto_pack', 15_000_000, false],
      ['acquisto_pack', 0, true],
      ['buyback', 27_000_000, false],
      ['vendita', 40_000_000, false],
      ['acquisto_mercato', 12_000_000, false],
    ]);
    expect(m[0]).toMatchObject({ cartaRif: `${A.cyRegistro}:1001`, controparte: A.cyMinter, indiceEvento: 12 });
    expect(m[3]).toMatchObject({ cartaRif: `${A.cyRegistro}:1001`, controparte: A.cyBuyback });
    expect(m[4]!.controparte).toBe(A.altroEvm);
  });

  it('stima il pagamento con carta al prezzo del pack quando è noto', () => {
    const m = d.decodifica(datati('courtyard-polygon'), ctx({ prezzoPack: () => 25_000_000 }));
    expect(m.find((x) => x.stimato)).toMatchObject({ importoMicro: 25_000_000, controparte: A.cyCanaleCarta });
  });

  it('non conta il canale carta prima della sua data di validità', () => {
    const log = datati('courtyard-polygon').map((l) => ({ ...l, istante: '2026-05-01T00:00:00.000Z' }));
    expect(d.decodifica(log, ctx()).some((x) => x.stimato)).toBe(false);
  });

  it('non duplica', async () => {
    await verificaNonDuplicazione(d, datati('courtyard-polygon'));
  });
});

describe('Beezie · Base', () => {
  const d = beezieBase;

  it('chiede Played sulle claw machine; il buyback solo se abilitato', () => {
    expect(d.filtri(ctx())).toEqual([{ indirizzi: [A.bzClaw], topics: [EVENTI.played, topicIndirizzo(A.utenteEvm!)] }]);
    expect(d.filtri(ctx({ beezieBaseBuyback: true }))).toHaveLength(2);
  });

  it('Played = acquisto con l\'importo indicizzato', () => {
    expect(d.decodifica(datati('beezie-base'), ctx())).toEqual([expect.objectContaining({
      piattaforma: 'beezie', chain: 'base', tipo: 'acquisto_pack', importoMicro: 25_000_000, controparte: A.bzClaw,
    })]);
  });

  it('con il buyback da validare abilitato, USDC dai wallet di gestione = buyback', () => {
    const m = d.decodifica(datati('beezie-base'), ctx({ beezieBaseBuyback: true }));
    expect(m.map((x) => x.tipo)).toEqual(['acquisto_pack', 'buyback']);
    expect(m[1]).toMatchObject({ importoMicro: 18_000_000, controparte: A.bzGestione });
  });

  it('non duplica', async () => {
    await verificaNonDuplicazione(d, datati('beezie-base'), { beezieBaseBuyback: true });
  });
});
