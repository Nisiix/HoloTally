import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma } from '@holotally/core';
import { Registro } from '../src/registro.ts';

const voce = (v: Partial<IndirizzoPiattaforma>): IndirizzoPiattaforma => ({
  piattaforma: 'collector_crypt', chain: 'solana', indirizzo: 'RaccoltaA', ruolo: 'raccolta',
  validoDa: null, validoA: null, fonte: 'test', ...v,
});

const registro = new Registro([
  voce({ indirizzo: 'RaccoltaA' }),
  voce({ indirizzo: 'RaccoltaVecchia', validoA: '2025-11-30' }),
  voce({ indirizzo: 'RaccoltaNuova', validoDa: '2026-01-01' }),
  voce({ indirizzo: 'RaccoltaA', ruolo: 'team' }),
  voce({ piattaforma: 'courtyard', chain: 'polygon', indirizzo: '0xAAAA000000000000000000000000000000000001', ruolo: 'raccolta' }),
]);

describe('Registro', () => {
  it('filtra per piattaforma, chain e ruolo', () => {
    expect(registro.indirizzi({ piattaforma: 'collector_crypt', chain: 'solana', ruolo: 'raccolta' }).sort()).toEqual(
      ['RaccoltaA', 'RaccoltaNuova', 'RaccoltaVecchia'],
    );
    expect(registro.indirizzi({ chain: 'polygon' })).toEqual(['0xaaaa000000000000000000000000000000000001']);
  });

  it('tiene conto delle date di validità rispetto alla data della transazione', () => {
    const d = '2025-11-30T23:00:00Z';
    expect(registro.ha('RaccoltaVecchia', { chain: 'solana', ruolo: 'raccolta', data: d })).toBe(true);
    expect(registro.ha('RaccoltaVecchia', { chain: 'solana', ruolo: 'raccolta', data: '2025-12-01T00:00:01Z' })).toBe(false);
    expect(registro.ha('RaccoltaNuova', { chain: 'solana', ruolo: 'raccolta', data: '2025-12-31T23:59:59Z' })).toBe(false);
    expect(registro.ha('RaccoltaNuova', { chain: 'solana', ruolo: 'raccolta', data: '2026-01-01T00:00:00Z' })).toBe(true);
  });

  it('confronta gli indirizzi EVM senza distinguere maiuscole e minuscole', () => {
    expect(registro.ha('0xaaaa000000000000000000000000000000000001', { chain: 'polygon', ruolo: 'raccolta' })).toBe(true);
    expect(registro.ha('0xAAAA000000000000000000000000000000000001', { chain: 'polygon' })).toBe(true);
  });

  it('elenca i ruoli di un indirizzo e le piattaforme presenti su una chain', () => {
    expect(registro.ruoliDi('RaccoltaA', 'solana').map((r) => r.ruolo).sort()).toEqual(['raccolta', 'team']);
    expect(registro.piattaformeSu('solana')).toEqual(['collector_crypt']);
  });

  it('aggiunge voci scoperte senza duplicarle', () => {
    const r = new Registro([]);
    const v = voce({ piattaforma: 'courtyard', chain: 'polygon', indirizzo: '0xB000000000000000000000000000000000000001', ruolo: 'minter' });
    expect(r.aggiungi([v, { ...v, indirizzo: v.indirizzo.toLowerCase() }])).toHaveLength(1);
    expect(r.aggiungi([v])).toHaveLength(0);
    expect(r.voci).toHaveLength(1);
  });
});
