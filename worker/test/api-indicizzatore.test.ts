/** API interna dell'indicizzatore: token, validazione, limiti e scritture idempotenti su D1. */
import { describe, expect, it } from 'vitest';
import type { Movimento } from '@holotally/core';
import { riduciDatiCarta } from '../../indexer/src/carte/metadati.ts';
import { MAX_LOTTO } from '../src/rotte/indicizzatore.ts';
import { attivaPro, rendiPro } from './d1.ts';
import { EVM_1, SOL_1, SOL_2 } from './aiuti.ts';
import { corpo, creaBanco, TOKEN_INDICIZZATORE, type Banco } from './api.ts';

const B = '/api/interno/indicizzatore';
const AUT = { Authorization: `Bearer ${TOKEN_INDICIZZATORE}` };

function chiama(b: Banco, metodo: string, percorso: string, dati?: unknown) {
  return b.richiesta(metodo, `${B}${percorso}`, { intestazioni: AUT, ...(dati === undefined ? {} : { corpo: dati }) });
}

const MOV: Movimento = {
  chain: 'solana',
  tx: 'tx1',
  indiceEvento: 0,
  data: '2026-12-01T10:00:00Z',
  wallet: SOL_1,
  piattaforma: 'collector_crypt',
  tipo: 'acquisto_pack',
  importoMicro: 25_000_000,
  token: 'USDC',
  stimato: false,
  cartaRif: 'MintCarta111111111111111111111111111111111',
  controparte: SOL_2,
};

describe('autenticazione', () => {
  it('senza token o con un token sbagliato: 403', async () => {
    const b = creaBanco();
    const senza = await b.richiesta('GET', `${B}/registro`);
    expect(senza.status).toBe(403);
    expect(await corpo(senza)).toEqual({ errore: { codice: 'non_autenticato' } });
    expect((await b.richiesta('GET', `${B}/registro`, { intestazioni: { Authorization: 'Bearer sbagliato' } })).status).toBe(403);
    expect((await b.richiesta('GET', `${B}/registro`, { intestazioni: { Authorization: `Bearer ${TOKEN_INDICIZZATORE}x` } })).status).toBe(403);
  });

  it('token non configurato: 503, anche con un Bearer qualsiasi', async () => {
    const b = creaBanco({ INDICIZZATORE_TOKEN: '' });
    expect((await b.richiesta('GET', `${B}/registro`, { intestazioni: { Authorization: 'Bearer ' } })).status).toBe(503);
  });

  it('una sessione utente non basta', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('a@esempio.it');
    expect((await b.richiesta('GET', `${B}/registro`, { cookie })).status).toBe(403);
  });
});

describe('registro e movimenti', () => {
  it('legge il registro e aggiunge voci ignorando i duplicati', async () => {
    const b = creaBanco();
    const prima = (await corpo<{ indirizzi: unknown[] }>(await chiama(b, 'GET', '/registro'))).indirizzi.length;
    const voce = { piattaforma: 'beezie', chain: 'base', indirizzo: EVM_1.toLowerCase(), ruolo: 'operatore', validoDa: null, validoA: null, fonte: 'scoperta' };
    expect((await chiama(b, 'POST', '/indirizzi', { voci: [voce, voce] })).status).toBe(200);
    expect((await chiama(b, 'POST', '/indirizzi', { voci: [voce] })).status).toBe(200);
    expect((await corpo<{ indirizzi: unknown[] }>(await chiama(b, 'GET', '/registro'))).indirizzi.length).toBe(prima + 1);
  });

  it('salva movimenti, carte e passaggi in modo idempotente (nessun duplicato rieseguendo)', async () => {
    const b = creaBanco();
    const lotto = [MOV, { ...MOV, tx: 'tx2', tipo: 'buyback', data: '2026-12-02T10:00:00Z', controparte: SOL_2 }];
    expect(await corpo(await chiama(b, 'POST', '/movimenti', { movimenti: lotto }))).toEqual({ salvati: 2 });
    expect((await chiama(b, 'POST', '/movimenti', { movimenti: lotto })).status).toBe(200);
    expect(await b.db.prepare('select count(*) as n from movimenti').first<number>('n')).toBe(2);
    expect(await b.db.prepare('select count(*) as n from carte').first<number>('n')).toBe(1);
    expect(await b.db.prepare('select count(*) as n from passaggi_carta').first<number>('n')).toBe(2);
    const carta = await b.db.prepare('select id, contratto, token_id, proprietario from carte').first<Record<string, unknown>>();
    expect(carta).toMatchObject({ contratto: MOV.cartaRif, token_id: '0', proprietario: SOL_2 });
    const m = await b.db.prepare(`select carta_id, data, stimato from movimenti where tx = 'tx1'`).first<Record<string, unknown>>();
    expect(m).toEqual({ carta_id: carta!.id, data: '2026-12-01T10:00:00.000Z', stimato: 0 });
    // Un aggiornamento dello stesso movimento sostituisce i valori.
    await chiama(b, 'POST', '/movimenti', { movimenti: [{ ...MOV, importoMicro: 1 }] });
    expect(await b.db.prepare(`select importo_micro from movimenti where tx = 'tx1'`).first<number>('importo_micro')).toBe(1);
    expect(await corpo(await chiama(b, 'POST', '/acquisti-pack', { wallet: SOL_1, piattaforma: 'collector_crypt' }))).toEqual({ presenti: true });
    expect(await corpo(await chiama(b, 'POST', '/acquisti-pack', { wallet: SOL_2, piattaforma: 'collector_crypt' }))).toEqual({ presenti: false });
  });

  it('movimento EVM con carta contratto:tokenId', async () => {
    const b = creaBanco();
    const evm: Movimento = { ...MOV, chain: 'polygon', wallet: EVM_1.toLowerCase(), cartaRif: `${EVM_1.toLowerCase()}:42`, controparte: null };
    await chiama(b, 'POST', '/movimenti', { movimenti: [evm] });
    expect(await b.db.prepare('select token_id from carte').first<string>('token_id')).toBe('42');
  });

  it('validazione: campi sbagliati, lotto troppo grande, corpo troppo grande', async () => {
    const b = creaBanco();
    for (const sbagliato of [
      { ...MOV, chain: 'ethereum' },
      { ...MOV, importoMicro: -1 },
      { ...MOV, importoMicro: 1.5 },
      { ...MOV, data: 'ieri' },
      { ...MOV, stimato: 'no' },
      { ...MOV, tipo: 'scommessa' },
      { ...MOV, chain: 'polygon', cartaRif: 'senza-due-punti' },
    ]) {
      const r = await chiama(b, 'POST', '/movimenti', { movimenti: [sbagliato] });
      expect(r.status, JSON.stringify(sbagliato)).toBe(400);
    }
    const troppi = Array.from({ length: MAX_LOTTO + 1 }, (_, i) => ({ ...MOV, tx: `t${i}` }));
    expect((await chiama(b, 'POST', '/movimenti', { movimenti: troppi })).status).toBe(400);
    expect((await chiama(b, 'POST', '/indirizzi', { voci: [], extra: 'x'.repeat(300_000) })).status).toBe(400);
    expect(await b.db.prepare('select count(*) as n from movimenti').first<number>('n')).toBe(0);
  });
});

describe('stato, piani e impostazioni', () => {
  it('stati da leggere e aggiornamento a lotti', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('a@esempio.it');
    await b.richiesta('POST', '/api/dati/wallet', { cookie, corpo: { indirizzo: SOL_1 } });
    const ora = new Date(Date.now() + 1000).toISOString();
    const { stati } = await corpo<{ stati: { indirizzo: string; storicoCompleto: boolean }[] }>(
      await chiama(b, 'POST', '/stati/da-leggere', { ora, limite: 10, chain: ['solana'] }),
    );
    expect(stati).toHaveLength(1);
    expect(stati[0]).toMatchObject({ indirizzo: SOL_1, storicoCompleto: false });
    const nuovo = { ...stati[0]!, ultimoCursore: '{"conti":{}}', storicoCompleto: true, ultimaLettura: ora, prossimaLettura: '2030-01-01T00:00:00Z', erroriConsecutivi: 0, ultimoErrore: null };
    expect(await corpo(await chiama(b, 'POST', '/stati', { stati: [nuovo, { ...nuovo, indirizzo: SOL_2 }] }))).toEqual({ aggiornati: 1 });
    expect((await corpo<{ stati: unknown[] }>(await chiama(b, 'POST', '/stati/da-leggere', { ora, limite: 10, chain: ['solana'] }))).stati).toEqual([]);
    expect((await chiama(b, 'POST', '/stati/da-leggere', { ora, limite: 0, chain: ['solana'] })).status).toBe(400);
  });

  it('piano migliore tra chi segue ogni indirizzo, nell\'ordine richiesto', async () => {
    const b = creaBanco();
    const a = await b.accedi('a@esempio.it');
    const c = await b.accedi('c@esempio.it');
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    await b.richiesta('POST', '/api/dati/wallet', { cookie: c.cookie, corpo: { indirizzo: SOL_1 } });
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: EVM_1 } });
    await attivaPro(b.db, true);
    await rendiPro(b.db, c.id);
    const r = await chiama(b, 'POST', '/piani', {
      indirizzi: [{ chain: 'solana', indirizzo: SOL_1 }, { chain: 'base', indirizzo: EVM_1.toLowerCase() }, { chain: 'solana', indirizzo: SOL_2 }],
    });
    expect(await corpo(r)).toEqual({ piani: ['pro', 'free', null] });
  });

  it('impostazioni: solo chiavi indicizzatore_* in scrittura, pro_attivo in sola lettura', async () => {
    const b = creaBanco();
    const chiave = '/impostazioni/indicizzatore_scoperta_claw_beezie';
    expect(await corpo(await chiama(b, 'GET', chiave))).toEqual({ valore: null });
    expect((await chiama(b, 'PUT', chiave, { valore: { blocco: 123 } })).status).toBe(200);
    expect(await corpo(await chiama(b, 'GET', chiave))).toEqual({ valore: { blocco: 123 } });
    expect(await corpo(await chiama(b, 'GET', '/impostazioni/pro_attivo'))).toEqual({ valore: false });
    expect((await chiama(b, 'PUT', '/impostazioni/pro_attivo', { valore: true })).status).toBe(400);
    expect((await chiama(b, 'GET', '/impostazioni/altro')).status).toBe(400);
  });
});

describe('cambi, controlli, regole e carte', () => {
  it('cambi: salva e legge l\'ultimo giorno', async () => {
    const b = creaBanco();
    expect(await corpo(await chiama(b, 'GET', '/cambi/ultimo'))).toEqual({ giorno: null });
    await chiama(b, 'POST', '/cambi', { cambi: [{ giorno: '2026-12-01', eurPerUsd: 0.9, fonte: 'BCE' }, { giorno: '2026-12-02', eurPerUsd: 0.91, fonte: 'BCE' }] });
    expect(await corpo(await chiama(b, 'GET', '/cambi/ultimo'))).toEqual({ giorno: '2026-12-02' });
    expect((await chiama(b, 'POST', '/cambi', { cambi: [{ giorno: '2026-02-30', eurPerUsd: 0.9, fonte: 'BCE' }] })).status).toBe(400);
  });

  it('controlli: totale del giorno e salvataggio', async () => {
    const b = creaBanco();
    await chiama(b, 'POST', '/movimenti', { movimenti: [MOV, { ...MOV, tx: 'tx9', stimato: true }] });
    expect(await corpo(await chiama(b, 'POST', '/controlli/totale-giorno', { giorno: '2026-12-01', piattaforma: 'collector_crypt' }))).toEqual({
      totaleMicro: 25_000_000,
    });
    const controllo = { giorno: '2026-12-01', piattaforma: 'collector_crypt', totaleIndiceMicro: 25_000_000, totaleDefillamaUsd: 26, scartoQuota: 0.04, allarme: false };
    expect((await chiama(b, 'POST', '/controlli', { controlli: [controllo] })).status).toBe(200);
    expect((await chiama(b, 'POST', '/controlli', { controlli: [controllo] })).status).toBe(200);
    expect(await b.db.prepare('select count(*) as n from controlli_totali').first<number>('n')).toBe(1);
  });

  it('regole: sorgenti attive, nuova versione, ultimo hash e lettura', async () => {
    const b = creaBanco();
    await b.db.prepare(`insert into sorgenti_regole (url, piattaforma, pack_slug, attiva) values ('https://esempio/regole', 'courtyard', 'base', 1)`).run();
    expect((await corpo<{ sorgenti: unknown[] }>(await chiama(b, 'GET', '/regole/sorgenti'))).sorgenti).toEqual([
      { url: 'https://esempio/regole', piattaforma: 'courtyard', packSlug: 'base', ultimaLettura: null },
    ]);
    const regola = { piattaforma: 'courtyard', packSlug: 'base', nome: 'Base', urlFonte: 'https://esempio/regole', lettoIl: '2026-12-01T00:00:00Z', prezzoMicro: 25_000_000, hash: 'h1' };
    await chiama(b, 'POST', '/regole', { regola });
    await chiama(b, 'POST', '/regole', { regola });
    expect(await corpo(await chiama(b, 'POST', '/regole/ultimo-hash', { piattaforma: 'courtyard', packSlug: 'base' }))).toEqual({ hash: 'h1' });
    await chiama(b, 'POST', '/regole/lettura', { url: 'https://esempio/regole', ora: '2026-12-02T00:00:00Z' });
    expect(await b.db.prepare('select ultima_lettura from sorgenti_regole').first<string>('ultima_lettura')).toBe('2026-12-02T00:00:00.000Z');
    expect(await b.db.prepare('select count(*) as n from regole_pack').first<number>('n')).toBe(1);
  });

  it('carte: da aggiornare e aggiornamento dei metadati', async () => {
    const b = creaBanco();
    await chiama(b, 'POST', '/movimenti', { movimenti: [MOV] });
    const { carte } = await corpo<{ carte: { id: number; tokenId: string }[] }>(
      await chiama(b, 'POST', '/carte/da-aggiornare', { limite: 10, primaDi: '2026-01-01T00:00:00Z' }),
    );
    expect(carte).toHaveLength(1);
    const dati = { nome: 'Pikachu', grader: 'PSA', voto: '10', certificato: '12345678', valoreDichiaratoMicro: 100_000_000, metadati: { set: 'Base' } };
    expect(await corpo(await chiama(b, 'POST', '/carte', { carte: [{ id: carte[0]!.id, dati, ora: '2026-12-03T00:00:00Z' }] }))).toEqual({ aggiornate: 1 });
    const riga = await b.db.prepare('select nome, certificato, metadati from carte').first();
    expect(riga).toEqual({ nome: 'Pikachu', certificato: '12345678', metadati: '{"set":"Base"}' });
    expect((await corpo<{ carte: unknown[] }>(await chiama(b, 'POST', '/carte/da-aggiornare', { limite: 10, primaDi: '2026-01-01T00:00:00Z' }))).carte).toEqual([]);
  });

  it('carte: metadati oltre 20.000 caratteri rifiutati; gli stessi ridotti dall\'indicizzatore accettati', async () => {
    const b = creaBanco();
    await chiama(b, 'POST', '/movimenti', { movimenti: [MOV] });
    const { carte } = await corpo<{ carte: { id: number }[] }>(
      await chiama(b, 'POST', '/carte/da-aggiornare', { limite: 10, primaDi: '2026-01-01T00:00:00Z' }),
    );
    const attributi = Array.from({ length: 200 }, (_, i) => ({ trait_type: `Tratto ${i}`, value: 'z'.repeat(500) }));
    const grezzi = { nome: 'N'.repeat(500), grader: null, voto: null, certificato: null, valoreDichiaratoMicro: null, metadati: { fonte: 'das', attributi } };
    const voce = (dati: unknown) => ({ carte: [{ id: carte[0]!.id, dati, ora: '2026-12-03T00:00:00Z' }] });
    expect((await chiama(b, 'POST', '/carte', voce(grezzi))).status).toBe(400);
    expect(await corpo(await chiama(b, 'POST', '/carte', voce(riduciDatiCarta(grezzi))))).toEqual({ aggiornate: 1 });
  });
});
