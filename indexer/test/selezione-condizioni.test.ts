import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { Registro } from '../src/registro.ts';
import { decodificatoriEvm, decodificatoriSolana } from '../src/decodificatori/index.ts';
import { applicaCondizioni } from '../src/lettura/condizioni.ts';
import { collectorCryptSolana } from '../src/decodificatori/collector-crypt-solana.ts';
import type { TransazioneSolana } from '../src/rpc/tipi-solana.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { leggiFixture } from './aiuti.ts';

const A = leggiFixture<Record<string, string>>('indirizzi.json');
const voci = leggiFixture<IndirizzoPiattaforma[]>('registro.json');
const registro = new Registro(voci);
const tx = (nome: string) => leggiFixture<TransazioneSolana>(`solana/${nome}.json`);

describe('scelta dei decodificatori dal registro', () => {
  it('sceglie le strategie delle piattaforme presenti nel registro per la chain', () => {
    expect(decodificatoriSolana(registro).map((d) => d.piattaforma).sort()).toEqual(['beezie', 'collector_crypt', 'phygitals']);
    expect(decodificatoriEvm('polygon', registro).map((d) => d.piattaforma)).toEqual(['courtyard']);
    expect(decodificatoriEvm('base', registro).map((d) => d.piattaforma).sort()).toEqual(['beezie', 'collector_crypt']);
  });

  it('senza voci nel registro non sceglie nulla', () => {
    const soloCourtyard = new Registro(voci.filter((v) => v.piattaforma === 'courtyard'));
    expect(decodificatoriSolana(soloCourtyard)).toEqual([]);
    expect(decodificatoriEvm('base', soloCourtyard)).toEqual([]);
  });
});

describe('applicaCondizioni (buyback solo per chi ha comprato pack)', () => {
  const ctx = { wallet: A.utenteSol!, registro };
  const buyback = collectorCryptSolana.decodifica(tx('cc-buyback'), ctx);
  const acquisto = collectorCryptSolana.decodifica(tx('cc-acquisto'), ctx);

  it('scarta il buyback di un wallet senza acquisti di pack', async () => {
    const repo = new RepositoryMemoria();
    await expect(applicaCondizioni(buyback, (w, p) => repo.haAcquistiPack(w, p))).resolves.toEqual([]);
  });

  it('tiene il buyback se l\'acquisto è nello stesso lotto', async () => {
    const repo = new RepositoryMemoria();
    const r = await applicaCondizioni([...buyback, ...acquisto], (w, p) => repo.haAcquistiPack(w, p));
    expect(r.map((m) => m.tipo)).toEqual(['buyback', 'acquisto_pack']);
    expect(r[0]).not.toHaveProperty('condizione');
  });

  it('tiene il buyback se l\'acquisto è già nello storico salvato', async () => {
    const repo = new RepositoryMemoria();
    await repo.salvaMovimenti(acquisto);
    const r = await applicaCondizioni(buyback, (w, p) => repo.haAcquistiPack(w, p));
    expect(r).toHaveLength(1);
  });

  it('un acquisto su un\'altra piattaforma non basta', async () => {
    const repo = new RepositoryMemoria();
    await repo.salvaMovimenti(acquisto.map((m) => ({ ...m, piattaforma: 'phygitals' as const })));
    await expect(applicaCondizioni(buyback, (w, p) => repo.haAcquistiPack(w, p))).resolves.toEqual([]);
  });
});
