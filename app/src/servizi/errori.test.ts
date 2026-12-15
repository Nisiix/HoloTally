import { describe, expect, it, vi } from 'vitest';
import { CODICI_ERRORE, ErroreServizio, codiceDa, codiceDaRisposta, messaggioErrore } from './errori.ts';
import { chiamaApi } from './http.ts';
import { invoca } from './funzioni.ts';
import it_ from '../i18n/it.json';
import en from '../i18n/en.json';

function rispostaJson(stato: number, corpo: unknown): Response {
  return new Response(corpo === undefined ? null : JSON.stringify(corpo), { status: stato, headers: { 'Content-Type': 'application/json' } });
}

function simulaFetch(risposta: () => Promise<Response>) {
  const finto = vi.fn((_url: string, _init?: RequestInit) => risposta());
  vi.stubGlobal('fetch', finto);
  return finto;
}

describe('mappa degli errori', () => {
  it('riconosce i codici dell\'API ({ errore: { codice } })', () => {
    for (const codice of ['non_autenticato', 'input_non_valido', 'limite_wallet', 'firma_non_valida', 'nonce_scaduto', 'troppe_richieste', 'servizio_non_configurato', 'pro_non_attivo', 'non_trovato', 'errore_interno', 'numero_limiti', 'limite_solo_pro', 'prova_gia_usata', 'wallet_duplicato', 'numero_massimo'] as const) {
      expect(codiceDa({ errore: { codice } })).toBe(codice);
      expect(codiceDaRisposta(400, { errore: { codice } })).toBe(codice);
    }
  });

  it('accetta anche { errore, messaggio } con il codice come testo (429 e 503)', () => {
    expect(codiceDaRisposta(429, { errore: 'troppe_richieste', messaggio: 'Riprova tra poco.' })).toBe('troppe_richieste');
    expect(codiceDaRisposta(503, { errore: 'servizio_non_configurato', messaggio: '…' })).toBe('servizio_non_configurato');
  });

  it('senza codice nel corpo usa lo stato HTTP', () => {
    expect(codiceDaRisposta(401, null)).toBe('non_autenticato');
    expect(codiceDaRisposta(404, {})).toBe('non_trovato');
    expect(codiceDaRisposta(429, 'testo')).toBe('troppe_richieste');
    expect(codiceDaRisposta(503, null)).toBe('servizio_non_configurato');
    expect(codiceDaRisposta(400, null)).toBe('input_non_valido');
    expect(codiceDaRisposta(500, { errore: { codice: 'sconosciuto' } })).toBe('errore_interno');
  });

  it('traduce gli errori di Better Auth ({ code, message } più status)', () => {
    expect(codiceDa({ code: 'INVALID_OTP', message: 'Invalid OTP', status: 400 })).toBe('codice_non_valido');
    expect(codiceDa({ code: 'OTP_EXPIRED', status: 400 })).toBe('codice_non_valido');
    expect(codiceDa({ code: 'TOO_MANY_ATTEMPTS', status: 403 })).toBe('codice_non_valido');
    expect(codiceDa({ code: 'INVALID_EMAIL', status: 400 })).toBe('input_non_valido');
    expect(codiceDa({ message: 'Too many requests', status: 429 })).toBe('troppe_richieste');
    expect(codiceDa({ errore: { codice: 'troppe_richieste' }, status: 429 })).toBe('troppe_richieste');
    expect(codiceDa({ status: 0, statusText: '' })).toBe('rete');
    expect(codiceDa({ code: 'QUALCOSA', status: 500 })).toBe('errore_interno');
  });

  it('distingue la rete assente da un errore sconosciuto, senza esporre dettagli', () => {
    expect(codiceDa(new TypeError('Failed to fetch'))).toBe('rete');
    expect(codiceDa(new Error('stack interno con /percorso/segreto'))).toBe('errore_interno');
    expect(codiceDa(null)).toBe('errore_interno');
    expect(codiceDa(new ErroreServizio('cambi_mancanti'))).toBe('cambi_mancanti');
  });

  it('numero_massimo (409) porta il massimo del piano, letto dal corpo dell\'API', async () => {
    expect(codiceDaRisposta(409, { errore: { codice: 'numero_massimo', massimo: 50 } })).toBe('numero_massimo');
    simulaFetch(async () => rispostaJson(409, { errore: { codice: 'numero_massimo', massimo: 50 } }));
    await expect(chiamaApi('POST', '/dati/carte-ritiro', { corpo: {} })).rejects.toMatchObject({ codice: 'numero_massimo', massimo: 50 });
    simulaFetch(async () => rispostaJson(403, { errore: { codice: 'limite_solo_pro' } }));
    await expect(chiamaApi('POST', '/dati/carte-seguite', { corpo: {} })).rejects.toMatchObject({ codice: 'limite_solo_pro', massimo: null });
  });

  it('messaggioErrore: chiave di traduzione e parametri (massimo solo se noto)', () => {
    expect(messaggioErrore(new ErroreServizio('numero_massimo', undefined, { massimo: 100 }))).toEqual({ chiave: 'errori.numero_massimo', parametri: { massimo: 100 } });
    expect(messaggioErrore({ errore: { codice: 'numero_massimo', massimo: 50 } })).toEqual({ chiave: 'errori.numero_massimo', parametri: { massimo: 50 } });
    expect(messaggioErrore(new ErroreServizio('numero_massimo'))).toEqual({ chiave: 'errori.numero_massimoSenzaNumero', parametri: {} });
    expect(messaggioErrore(new ErroreServizio('rete'))).toEqual({ chiave: 'errori.rete', parametri: {} });
    expect(it_.errori.numero_massimo).toContain('{massimo}');
    expect(en.errori.numero_massimo).toContain('{massimo}');
    expect(it_.errori.numero_massimoSenzaNumero).toBeTruthy();
    expect(en.errori.numero_massimoSenzaNumero).toBeTruthy();
  });

  it('ogni codice ha un messaggio tradotto in italiano e in inglese', () => {
    for (const codice of CODICI_ERRORE) {
      expect((it_.errori as Record<string, string>)[codice], codice).toBeTruthy();
      expect((en.errori as Record<string, string>)[codice], codice).toBeTruthy();
    }
  });
});

describe('funzioni del Worker', () => {
  it('POST JSON su /api/funzioni/<nome> con il cookie della stessa origine', async () => {
    const finto = simulaFetch(async () => rispostaJson(200, { ok: true }));
    await expect(invoca('push-prova', { a: 1 })).resolves.toEqual({ ok: true });
    const [url, init] = finto.mock.calls[0]!;
    expect(url).toBe('/api/funzioni/push-prova');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', body: JSON.stringify({ a: 1 }) });
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('legge il codice dal corpo { errore: { codice } }', async () => {
    simulaFetch(async () => rispostaJson(400, { errore: { codice: 'firma_non_valida' } }));
    await expect(invoca('wallet-verifica')).rejects.toMatchObject({ codice: 'firma_non_valida' });
  });

  it('usa lo stato HTTP quando il corpo non ha un codice', async () => {
    simulaFetch(async () => new Response('Too Many Requests', { status: 429 }));
    await expect(invoca('anteprima')).rejects.toMatchObject({ codice: 'troppe_richieste' });
  });

  it('senza sessione risponde non_autenticato', async () => {
    simulaFetch(async () => rispostaJson(401, { errore: { codice: 'non_autenticato' } }));
    await expect(invoca('wallet-nonce')).rejects.toMatchObject({ codice: 'non_autenticato' });
  });

  it('segnala la rete quando il Worker non risponde', async () => {
    simulaFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(invoca('anteprima')).rejects.toMatchObject({ codice: 'rete' });
  });
});
