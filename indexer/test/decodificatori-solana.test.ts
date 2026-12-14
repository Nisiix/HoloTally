import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { Registro } from '../src/registro.ts';
import { collectorCryptSolana } from '../src/decodificatori/collector-crypt-solana.ts';
import { phygitalsSolana } from '../src/decodificatori/phygitals-solana.ts';
import { beezieSolana } from '../src/decodificatori/beezie-solana.ts';
import { chiaveMovimento, type ContestoDecodifica, type DecodificatoreSolana } from '../src/decodificatori/tipi.ts';
import type { TransazioneSolana } from '../src/rpc/tipi-solana.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { leggiFixture } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const registro = new Registro(leggiFixture<IndirizzoPiattaforma[]>('registro.json'));
const tx = (nome: string) => leggiFixture<TransazioneSolana>(`solana/${nome}.json`);
const ctx = (wallet = A.utenteSol!): ContestoDecodifica => ({ wallet, registro });
const firmaDi = (nome: string) => tx(nome).transaction.signatures[0]!;

async function verificaNonDuplicazione(d: DecodificatoreSolana, nomi: string[]) {
  const prima = nomi.flatMap((n) => d.decodifica(tx(n), ctx()));
  const seconda = nomi.flatMap((n) => d.decodifica(tx(n), ctx()));
  expect(seconda).toEqual(prima);
  expect(new Set(prima.map(chiaveMovimento)).size).toBe(prima.length);
  const repo = new RepositoryMemoria();
  await repo.salvaMovimenti(prima);
  await repo.salvaMovimenti(seconda);
  expect(repo.movimenti).toHaveLength(prima.length);
  expect(prima.length).toBeGreaterThan(0);
}

describe('Collector Crypt · Solana', () => {
  const d = collectorCryptSolana;

  it('USDC dal wallet alla raccolta = acquisto di un pack', () => {
    expect(d.decodifica(tx('cc-acquisto'), ctx())).toEqual([{
      chain: 'solana', tx: firmaDi('cc-acquisto'), indiceEvento: 1, data: '2026-12-01T10:00:00.000Z', wallet: A.utenteSol,
      piattaforma: 'collector_crypt', tipo: 'acquisto_pack', importoMicro: 25_000_000, token: 'USDC', stimato: false,
      cartaRif: null, controparte: A.ccRaccolta,
    }]);
  });

  it('USDC dalla raccolta al wallet = buyback condizionato agli acquisti', () => {
    const [m] = d.decodifica(tx('cc-buyback'), ctx());
    expect(m).toMatchObject({ tipo: 'buyback', importoMicro: 20_000_000, condizione: 'richiede_acquisti_pack', indiceEvento: 2 });
  });

  it('esclude i mittenti del team', () => {
    expect(d.decodifica(tx('cc-team'), ctx(A.ccTeam))).toEqual([]);
  });

  it('rispetta le date di validità della raccolta', () => {
    expect(d.decodifica(tx('cc-raccolta-scaduta'), ctx())).toEqual([]);
  });

  it('registra l\'NFT ricevuto dal team come trasferimento in entrata con il mint', () => {
    expect(d.decodifica(tx('cc-nft'), ctx())).toEqual([expect.objectContaining({
      tipo: 'trasferimento_in', importoMicro: 0, cartaRif: A.mintCarta, controparte: A.ccTeam,
    })]);
  });

  it('non attribuisce alla piattaforma un NFT scambiato senza indirizzi del registro', () => {
    expect(d.decodifica(tx('nft-uscita-senza-piattaforma'), ctx())).toEqual([]);
  });

  it('ignora transazioni fallite e transazioni di altre piattaforme', () => {
    expect(d.decodifica(tx('fallita'), ctx())).toEqual([]);
    expect(d.decodifica(tx('ph-acquisto'), ctx())).toEqual([]);
  });

  it('non duplica: stesso input due volte, stesse chiavi, scrittura idempotente', async () => {
    await verificaNonDuplicazione(d, ['cc-acquisto', 'cc-buyback', 'cc-nft']);
  });
});

describe('Phygitals · Solana', () => {
  const d = phygitalsSolana;

  it('USDC verso la raccolta = acquisto; USDC dall\'indirizzo di buyback = buyback', () => {
    expect(d.decodifica(tx('ph-acquisto'), ctx())).toEqual([
      expect.objectContaining({ piattaforma: 'phygitals', tipo: 'acquisto_pack', importoMicro: 50_000_000, controparte: A.phRaccolta }),
    ]);
    expect(d.decodifica(tx('ph-buyback'), ctx())).toEqual([
      expect.objectContaining({ tipo: 'buyback', importoMicro: 40_000_000, condizione: 'richiede_acquisti_pack' }),
    ]);
  });

  it('esclude gli indirizzi interni e le commissioni', () => {
    expect(d.decodifica(tx('ph-esclusi'), ctx())).toEqual([]);
  });

  it('non produce nulla per un indirizzo della piattaforma', () => {
    expect(d.decodifica(tx('ph-buyback'), ctx(A.phRaccolta))).toEqual([]);
  });

  it('non duplica', async () => {
    await verificaNonDuplicazione(d, ['ph-acquisto', 'ph-buyback', 'ph-esclusi']);
  });
});

describe('Beezie · Solana', () => {
  const d = beezieSolana;

  it('BuybackExecuted (emit_cpi) = buyback con l\'importo netto e il mint della carta', () => {
    expect(d.decodifica(tx('bz-buyback-cpi'), ctx())).toEqual([expect.objectContaining({
      piattaforma: 'beezie', tipo: 'buyback', importoMicro: 28_500_000, cartaRif: A.mintCarta, controparte: A.bzProgramma,
      indiceEvento: 2,
    })]);
  });

  it('legge anche l\'evento dal log "Program data:" del programma', () => {
    expect(d.decodifica(tx('bz-buyback-log'), ctx())).toHaveLength(1);
  });

  it('ignora l\'evento se l\'utente è un altro wallet', () => {
    expect(d.decodifica(tx('bz-buyback-cpi'), ctx(A.altroSol))).toEqual([]);
  });

  it('non duplica', async () => {
    await verificaNonDuplicazione(d, ['bz-buyback-cpi', 'bz-buyback-log']);
  });
});
