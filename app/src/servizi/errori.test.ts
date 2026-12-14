import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CODICI_ERRORE, ErroreServizio, codiceDa } from './errori.ts';
import { invoca } from './funzioni.ts';
import { impostaClientPerTest } from './supabase.ts';
import it_ from '../i18n/it.json';
import en from '../i18n/en.json';

function clientConInvoke(invoke: (nome: string, opzioni: unknown) => Promise<unknown>): SupabaseClient {
  return { functions: { invoke } } as unknown as SupabaseClient;
}

function erroreHttp(stato: number, corpo: unknown) {
  return { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: new Response(JSON.stringify(corpo), { status: stato }) };
}

describe('mappa degli errori', () => {
  it('riconosce i codici delle Edge Functions', () => {
    for (const codice of ['non_autenticato', 'input_non_valido', 'limite_wallet', 'firma_non_valida', 'nonce_scaduto', 'troppe_richieste', 'servizio_non_configurato', 'pro_non_attivo', 'non_trovato', 'errore_interno'] as const) {
      expect(codiceDa({ errore: { codice } })).toBe(codice);
    }
  });

  it('riconosce le eccezioni del database sollevate come messaggio', () => {
    expect(codiceDa({ code: 'P0001', message: 'limite_wallet' })).toBe('limite_wallet');
    expect(codiceDa({ code: 'P0001', message: 'numero_limiti' })).toBe('numero_limiti');
    expect(codiceDa({ code: 'P0001', message: 'limite_solo_pro' })).toBe('limite_solo_pro');
    expect(codiceDa({ code: 'P0001', message: 'prova_gia_usata' })).toBe('prova_gia_usata');
  });

  it('traduce i codici Postgres più comuni', () => {
    expect(codiceDa({ code: '23505', message: 'duplicate key value' })).toBe('wallet_duplicato');
    expect(codiceDa({ code: '23514', message: 'violates check constraint' })).toBe('input_non_valido');
    expect(codiceDa({ code: '42501', message: 'permission denied' })).toBe('non_autenticato');
  });

  it('distingue la rete assente da un errore sconosciuto, senza esporre dettagli', () => {
    expect(codiceDa(new TypeError('Failed to fetch'))).toBe('rete');
    expect(codiceDa(new Error('stack interno con /percorso/segreto'))).toBe('errore_interno');
    expect(codiceDa(null)).toBe('errore_interno');
    expect(codiceDa(new ErroreServizio('cambi_mancanti'))).toBe('cambi_mancanti');
  });

  it('ogni codice ha un messaggio tradotto in italiano e in inglese', () => {
    for (const codice of CODICI_ERRORE) {
      expect((it_.errori as Record<string, string>)[codice], codice).toBeTruthy();
      expect((en.errori as Record<string, string>)[codice], codice).toBeTruthy();
    }
  });
});

describe('invoca le Edge Functions', () => {
  it('restituisce i dati della funzione', async () => {
    impostaClientPerTest(clientConInvoke(async () => ({ data: { ok: true }, error: null })));
    await expect(invoca('push-prova')).resolves.toEqual({ ok: true });
  });

  it('legge il codice dal corpo { errore: { codice } }', async () => {
    impostaClientPerTest(clientConInvoke(async () => ({ data: null, error: erroreHttp(400, { errore: { codice: 'firma_non_valida' } }) })));
    await expect(invoca('wallet-verifica')).rejects.toMatchObject({ codice: 'firma_non_valida' });
  });

  it('usa lo stato HTTP quando il corpo non ha un codice', async () => {
    impostaClientPerTest(clientConInvoke(async () => ({ data: null, error: erroreHttp(429, {}) })));
    await expect(invoca('anteprima')).rejects.toMatchObject({ codice: 'troppe_richieste' });
  });

  it('segnala la rete quando la funzione non risponde', async () => {
    impostaClientPerTest(clientConInvoke(async () => ({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request' } })));
    await expect(invoca('anteprima')).rejects.toMatchObject({ codice: 'rete' });
  });

  it('senza configurazione risponde servizio_non_configurato', async () => {
    impostaClientPerTest(null);
    await expect(invoca('anteprima')).rejects.toMatchObject({ codice: 'servizio_non_configurato' });
  });
});
