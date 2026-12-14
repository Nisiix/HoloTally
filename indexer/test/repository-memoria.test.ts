import { describe, expect, it } from 'vitest';
import type { Movimento } from '@holotally/core';
import { RepositoryMemoria } from '../src/repository/memoria.ts';

const m = (v: Partial<Movimento> = {}): Movimento => ({
  chain: 'solana', tx: 'T1', indiceEvento: 0, data: '2026-12-01T10:00:00.000Z', wallet: 'W', piattaforma: 'collector_crypt',
  tipo: 'acquisto_pack', importoMicro: 1_000_000, token: 'USDC', stimato: false, ...v,
});

describe('RepositoryMemoria', () => {
  it('scrive i movimenti in modo idempotente sulla chiave (chain, tx, indice, wallet)', async () => {
    const r = new RepositoryMemoria();
    await r.salvaMovimenti([m(), m({ indiceEvento: 1 })]);
    await r.salvaMovimenti([m(), m({ indiceEvento: 1 })]);
    await r.salvaMovimenti([m({ wallet: 'W2' })]);
    expect(r.movimenti).toHaveLength(3);
  });

  it('sa se un wallet ha acquisti di pack su una piattaforma', async () => {
    const r = new RepositoryMemoria();
    await r.salvaMovimenti([m({ tipo: 'buyback' })]);
    await expect(r.haAcquistiPack('W', 'collector_crypt')).resolves.toBe(false);
    await r.salvaMovimenti([m({ tx: 'T2' })]);
    await expect(r.haAcquistiPack('W', 'collector_crypt')).resolves.toBe(true);
    await expect(r.haAcquistiPack('W', 'phygitals')).resolves.toBe(false);
  });

  it('crea i passaggi delle carte dai movimenti con carta, senza duplicarli', async () => {
    const r = new RepositoryMemoria();
    const uscita = m({ tipo: 'trasferimento_out', cartaRif: 'MintX', controparte: 'W2', importoMicro: 0 });
    const entrata = m({ tipo: 'trasferimento_in', wallet: 'W2', cartaRif: 'MintX', controparte: 'W', importoMicro: 0 });
    await r.salvaMovimenti([uscita, entrata]);
    await r.salvaMovimenti([uscita]);
    expect(r.carte).toHaveLength(1);
    expect(r.passaggi).toHaveLength(1);
    expect(r.passaggi[0]).toMatchObject({ da: 'W', a: 'W2' });
  });
});
