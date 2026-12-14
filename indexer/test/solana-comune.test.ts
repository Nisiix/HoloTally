import { describe, expect, it } from 'vitest';
import { chiaviConti, dataTransazione, eventiAnchor, trasferimentiToken } from '../src/decodificatori/solana-comune.ts';
import type { TransazioneSolana } from '../src/rpc/tipi-solana.ts';
import { leggiFixture } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const tx = (nome: string) => leggiFixture<TransazioneSolana>(`solana/${nome}.json`);

describe('trasferimentiToken', () => {
  it('ricava proprietari, mint e importo da transferChecked di primo livello', () => {
    const t = trasferimentiToken(tx('cc-acquisto'));
    expect(t).toEqual([
      { indice: 1, mint: A.mintUsdc, da: A.utenteSol, a: A.ccRaccolta, importo: 25_000_000n, decimali: 6 },
    ]);
  });

  it('legge i transfer interni e ricava il mint dai saldi token', () => {
    const t = trasferimentiToken(tx('cc-buyback'));
    // computeBudget = 0, programma = 1, istruzione interna = 2.
    expect(t).toEqual([{ indice: 2, mint: A.mintUsdc, da: A.ccRaccolta, a: A.utenteSol, importo: 20_000_000n, decimali: 6 }]);
  });

  it('riconosce i trasferimenti di NFT (decimali 0) verso un conto appena creato', () => {
    const [t] = trasferimentiToken(tx('cc-nft'));
    expect(t).toMatchObject({ mint: A.mintCarta, da: A.ccTeam, a: A.utenteSol, importo: 1n, decimali: 0 });
  });

  it('ignora le transazioni fallite', () => {
    expect(trasferimentiToken(tx('fallita'))).toEqual([]);
  });
});

describe('eventiAnchor', () => {
  it('trova l\'evento emesso con emit_cpi nelle istruzioni interne del programma', () => {
    const eventi = eventiAnchor(tx('bz-buyback-cpi'), [A.bzProgramma!], 'BuybackExecuted');
    expect(eventi).toHaveLength(1);
    expect(eventi[0]!.indice).toBe(2);
    expect(eventi[0]!.corpo).toHaveLength(32 + 32 + 8 * 3);
  });

  it('trova l\'evento nei log "Program data:" solo se emesso dal programma indicato', () => {
    const eventi = eventiAnchor(tx('bz-buyback-log'), [A.bzProgramma!], 'BuybackExecuted');
    expect(eventi).toHaveLength(1);
    expect(eventi[0]!.indice).toBeGreaterThanOrEqual(100_000);
  });

  it('non trova nulla per un altro nome di evento', () => {
    expect(eventiAnchor(tx('bz-buyback-cpi'), [A.bzProgramma!], 'AltroEvento')).toEqual([]);
  });
});

describe('utilità', () => {
  it('elenca le chiavi dei conti e la data ISO del blocco', () => {
    const t = tx('cc-acquisto');
    expect(chiaviConti(t)).toContain(A.ataCcRaccolta);
    expect(dataTransazione(t)).toBe('2026-12-01T10:00:00.000Z');
  });
});
