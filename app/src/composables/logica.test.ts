import { describe, expect, it } from 'vitest';
import { usdcAMicro, type Limite, type Movimento } from '@holotally/core';
import { valutaLimiti, chiaveNomeLimite } from './limiti.ts';
import { differenzeRegole, raggruppaRegole } from './regole.ts';
import { costoAttesoCarta } from './costoAtteso.ts';
import type { Carta, RegolaPack } from '../servizi/modelli.ts';

function mov(data: string, usdc: number, piattaforma: Movimento['piattaforma'] = 'courtyard', tipo: Movimento['tipo'] = 'acquisto_pack'): Movimento {
  return { chain: 'polygon', tx: `0x${data}${usdc}`, indiceEvento: 0, data, wallet: '0xabc', piattaforma, tipo, importoMicro: usdcAMicro(usdc), token: 'USDC', stimato: false };
}

const cambi = new Map([['2026-12-01', 0.9]]);

describe('valutaLimiti', () => {
  const limite: Limite = { id: 'l1', periodo: 'mese', piattaforma: null, importoEur: 100, canale: 'email', attivo: true, ultimoAvviso: null };

  it('somma solo la spesa del mese corrente, al cambio del giorno', () => {
    const movimenti = [mov('2026-11-20T10:00:00Z', 500), mov('2026-12-02T10:00:00Z', 50), mov('2026-12-05T10:00:00Z', 30, 'courtyard', 'buyback')];
    const [v] = valutaLimiti([limite], movimenti, cambi, new Date('2026-12-14T10:00:00Z'));
    expect(v!.stato.spesoEur).toBe(45);
    expect(v!.stato.restanteEur).toBe(55);
    expect(v!.stato.superato).toBe(false);
  });

  it('un limite per piattaforma conta solo quella piattaforma', () => {
    const perCourtyard = { ...limite, piattaforma: 'courtyard' as const };
    const movimenti = [mov('2026-12-02T10:00:00Z', 50), mov('2026-12-03T10:00:00Z', 200, 'beezie')];
    const [v] = valutaLimiti([perCourtyard], movimenti, cambi, new Date('2026-12-14T10:00:00Z'));
    expect(v!.stato.spesoEur).toBe(45);
  });

  it('senza movimenti la spesa è zero', () => {
    const [v] = valutaLimiti([limite], [], new Map(), new Date('2026-12-14T10:00:00Z'));
    expect(v!.stato.spesoEur).toBe(0);
  });

  it('ha un nome per ogni periodo', () => {
    expect(chiaveNomeLimite({ periodo: 'giorno' })).toBe('limite.nomeGiorno');
    expect(chiaveNomeLimite({ periodo: 'settimana' })).toBe('limite.nomeSettimana');
    expect(chiaveNomeLimite({ periodo: 'mese' })).toBe('limite.nomeMese');
  });
});

function regola(parziale: Partial<RegolaPack>): RegolaPack {
  return {
    id: 1, piattaforma: 'collector_crypt', packSlug: 'base', nome: 'Pack base', fonte: 'esempio.test', lettoIl: '2026-12-01T00:00:00Z',
    prezzoMicro: usdcAMicro(50), fasce: [{ minUsd: 0, maxUsd: 100, probabilita: 0.9 }, { minUsd: 100, maxUsd: null, probabilita: 0.1 }],
    quotaBuyback: 0.85, finestraBuyback: '72 ore', hash: 'a', ...parziale,
  };
}

describe('archivio delle regole', () => {
  it('raggruppa le versioni per pack, dalla più recente, ordinando per piattaforma e nome', () => {
    const gruppi = raggruppaRegole([
      regola({ id: 1, lettoIl: '2026-11-01T00:00:00Z' }),
      regola({ id: 2, lettoIl: '2026-12-01T00:00:00Z', prezzoMicro: usdcAMicro(60) }),
      regola({ id: 3, piattaforma: 'beezie', packSlug: 'z', nome: 'Zeta' }),
      regola({ id: 4, piattaforma: 'beezie', packSlug: 'a', nome: 'Alfa' }),
    ]);
    expect(gruppi.map((g) => g.nome)).toEqual(['Alfa', 'Zeta', 'Pack base']);
    expect(gruppi[2]!.versioni.map((v) => v.id)).toEqual([2, 1]);
    expect(gruppi.map((g) => g.packSlug)).toEqual(['a', 'z', gruppi[2]!.versioni[0]!.packSlug]);
  });

  it('trova i campi cambiati tra due versioni', () => {
    const vecchia = regola({});
    expect(differenzeRegole(vecchia, vecchia)).toEqual([]);
    expect(differenzeRegole(regola({ prezzoMicro: usdcAMicro(60), quotaBuyback: 0.8 }), vecchia)).toEqual(['prezzo', 'quotaBuyback']);
    expect(differenzeRegole(regola({ fasce: [{ minUsd: 0, maxUsd: null, probabilita: 1 }] }), vecchia)).toEqual(['distribuzione']);
  });
});

describe('costo atteso di una carta', () => {
  const carta: Carta = {
    id: 7, piattaforma: 'collector_crypt', chain: 'solana', nome: 'Carta', grader: 'PSA', voto: '10', certificato: '123',
    valoreDichiaratoMicro: usdcAMicro(150), ultimaVenditaMicro: usdcAMicro(140), ultimaVenditaIl: null, proprietario: null, packSlug: 'base',
  };

  it('usa le funzioni di core sulla fascia di valore della carta', () => {
    const costo = costoAttesoCarta(carta, regola({}));
    expect(costo).not.toBeNull();
    expect(costo!.aperturePreviste).toBe(10);
    expect(costo!.costoLordoMicro).toBe(usdcAMicro(500));
    expect(costo!.costoNettoMicro).toBeLessThan(costo!.costoLordoMicro);
  });

  it('non mostra nulla se mancano dati o la distribuzione non è coerente', () => {
    expect(costoAttesoCarta(carta, null)).toBeNull();
    expect(costoAttesoCarta(carta, regola({ fasce: null }))).toBeNull();
    expect(costoAttesoCarta({ ...carta, valoreDichiaratoMicro: null }, regola({}))).toBeNull();
    expect(costoAttesoCarta(carta, regola({ fasce: [{ minUsd: 0, maxUsd: null, probabilita: 0.5 }] }))).toBeNull();
  });
});
