import { describe, expect, it } from 'vitest';
import type { Movimento } from '@holotally/core';
import { controllaTotali, CONFIG_CONTROLLO } from '../src/lavori/controllo.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { creaLog } from '../src/log.ts';
import { senzaAttesa } from './aiuti.ts';

const ORA = new Date('2026-12-14T06:00:00Z');
const GIORNO = '2026-12-13';
const ts = Date.parse(`${GIORNO}T00:00:00Z`) / 1000;

const acquisto = (v: Partial<Movimento>): Movimento => ({
  chain: 'solana', tx: 'T', indiceEvento: 0, data: `${GIORNO}T10:00:00.000Z`, wallet: 'W', piattaforma: 'collector_crypt',
  tipo: 'acquisto_pack', importoMicro: 100_000_000, token: 'USDC', stimato: false, ...v,
});

function web(valori: Record<string, number | 'errore'>) {
  const chieste: string[] = [];
  const f = (async (u: string | URL | Request) => {
    const url = String(u);
    chieste.push(url);
    const slug = /summary\/fees\/([^?]+)/.exec(url)?.[1] ?? '';
    const v = valori[slug];
    if (v === undefined) return new Response('', { status: 404 });
    if (v === 'errore') return new Response('', { status: 418 });
    return Response.json({ totalDataChart: [[ts - 86_400, 1], [ts, v]] });
  }) as typeof fetch;
  return { fetch: f, chieste };
}

describe('lavoro controllo', () => {
  it('usa gli slug di configurazione, non indirizzi', () => {
    expect(Object.values(CONFIG_CONTROLLO.slug).every((s) => /^[a-z0-9-]+$/.test(s))).toBe(true);
  });

  it('confronta i totali del giorno con DefiLlama e alza l\'allarme oltre la soglia', async () => {
    const repo = new RepositoryMemoria();
    await repo.salvaMovimenti([
      acquisto({}),
      acquisto({ tx: 'T2', stimato: true }),
      acquisto({ tx: 'T3', piattaforma: 'courtyard', importoMicro: 500_000_000 }),
      acquisto({ tx: 'T4', data: '2026-12-12T23:59:59.000Z' }),
    ]);
    const w = web({ 'collector-crypt': 1000, courtyard: 400, phygitals: 0, beezie: 'errore' });
    const righe: string[] = [];
    const r = await controllaTotali({ repo, log: creaLog('controllo', { scrivi: (x) => righe.push(x) }), fetch: w.fetch, ora: () => ORA, attendi: senzaAttesa });
    expect(w.chieste[0]).toContain('dataType=dailyFees');
    const cc = repo.controlli.find((c) => c.piattaforma === 'collector_crypt')!;
    expect(cc).toMatchObject({ giorno: GIORNO, totaleIndiceMicro: 100_000_000, totaleDefillamaUsd: 1000, allarme: false });
    expect(cc.scartoQuota).toBeCloseTo(-0.9);
    // Courtyard: l'indice (500 USDC) supera il totale della piattaforma (400): errore di decodifica.
    expect(repo.controlli.find((c) => c.piattaforma === 'courtyard')).toMatchObject({ allarme: true });
    expect(repo.controlli.find((c) => c.piattaforma === 'phygitals')).toMatchObject({ scartoQuota: null, allarme: false });
    expect(repo.controlli.find((c) => c.piattaforma === 'beezie')).toMatchObject({ totaleDefillamaUsd: null, allarme: false });
    expect(r).toEqual({ piattaforme: 4, allarmi: 1, errori: 1 });
    expect(righe.join()).not.toMatch(/[:,](500|400)[,}]/);
  });

  it('in modalità bidirezionale anche un indice troppo basso fa scattare l\'allarme', async () => {
    const repo = new RepositoryMemoria();
    await repo.salvaMovimenti([acquisto({})]);
    const w = web({ 'collector-crypt': 1000, courtyard: 0, phygitals: 0, beezie: 0 });
    await controllaTotali({
      repo, log: creaLog('controllo', { scrivi: () => {} }), fetch: w.fetch, ora: () => ORA, attendi: senzaAttesa,
      config: { ...CONFIG_CONTROLLO, modalita: 'bidirezionale' },
    });
    expect(repo.controlli.find((c) => c.piattaforma === 'collector_crypt')!.allarme).toBe(true);
  });
});
