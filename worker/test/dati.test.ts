/** Livello dati: le funzioni che sostituiscono le query dell'app e le funzioni Postgres. */
import { beforeEach, describe, expect, it } from 'vitest';
import { REGOLE_PIANO } from '@holotally/core';
import {
  aggiornaLimite,
  aggiungiWalletSolaLettura,
  avviaProva,
  carteConCertificato,
  carteDellUtente,
  consumaRichiesta,
  creaLimite,
  elencaCarteSeguite,
  elencaLimiti,
  elencaPackSeguiti,
  elencaWallet,
  eliminaAccount,
  ErroreDati,
  esportaDati,
  impostaProForzato,
  leggiAccountTest,
  leggiAbbonamento,
  leggiCambi,
  leggiCarta,
  leggiIndirizzi,
  leggiMovimenti,
  leggiPiano,
  leggiPreferenze,
  leggiProAttivo,
  leggiRegole,
  leggiTariffe,
  passaggiCarta,
  pulisciNonce,
  regolaAttuale,
  rimuoviIscrizionePush,
  rimuoviWallet,
  rinominaWallet,
  salvaIscrizionePush,
  salvaPreferenze,
  seguiCarta,
  seguiPack,
  smettiDiSeguireCarta,
  type DatiLimite,
} from '../src/dati/index.ts';
import { attivaPro, rendiPro } from './d1.ts';
import { A, ADESSO, B, conta, databaseConUtenti, EVM_1, evm, inserisciCarta, inserisciMovimento, SOL_1, SOL_2 } from './aiuti.ts';

let db: D1Database;

beforeEach(async () => {
  ({ db } = await databaseConUtenti());
});

/** Verifica che la promessa fallisca con un ErroreDati del codice indicato e lo restituisce. */
async function erroreDati(promessa: Promise<unknown>, codice: string): Promise<ErroreDati> {
  const e = await promessa.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ErroreDati);
  expect((e as ErroreDati).codice).toBe(codice);
  return e as ErroreDati;
}

const MENSILE: DatiLimite = { periodo: 'mese', piattaforma: null, importoEur: 100, canale: 'email', attivo: true };

describe('piano e prova gratuita', () => {
  it('leggono il Pro attivo, il piano e l\'abbonamento senza id Stripe', async () => {
    expect(await leggiProAttivo(db)).toBe(false);
    expect(await leggiPiano(db, A)).toBe('free');
    expect(await leggiAbbonamento(db, A)).toBeNull();
    await attivaPro(db, true);
    await db.prepare(`insert into abbonamenti (utente, stato, stripe_customer) values (?1, 'active', 'cus_1')`).bind(A).run();
    expect(await leggiProAttivo(db)).toBe(true);
    expect(await leggiPiano(db, A)).toBe('pro');
    const abbonamento = await leggiAbbonamento(db, A);
    expect(abbonamento).toMatchObject({ stato: 'active', prova_usata: false, prova_fino: null });
    expect(abbonamento).not.toHaveProperty('stripe_customer');
  });
  it('la prova non parte finché il Pro non è attivo, poi una sola volta', async () => {
    await erroreDati(avviaProva(db, A), 'pro_non_attivo');
    await attivaPro(db, true);
    const ora = new Date('2026-12-14T10:00:00.000Z');
    expect(await avviaProva(db, A, ora)).toBe('2026-12-28T10:00:00.000Z');
    await erroreDati(avviaProva(db, A), 'prova_gia_usata');
    expect(await leggiAbbonamento(db, A)).toMatchObject({ prova_usata: true, prova_fino: '2026-12-28T10:00:00.000Z' });
  });
  it('la prova in corso rende Pro; finita, si torna Free e non si ripete', async () => {
    await attivaPro(db, true);
    await avviaProva(db, A);
    expect(await leggiPiano(db, A)).toBe('pro');
    await db.prepare(`update abbonamenti set prova_fino = '2000-01-01T00:00:00.000Z'`).run();
    expect(await leggiPiano(db, A)).toBe('free');
    await erroreDati(avviaProva(db, A), 'prova_gia_usata');
  });
  it('vale anche per chi ha già una riga di abbonamento (cliente Stripe) senza prova', async () => {
    await attivaPro(db, true);
    await db.prepare(`insert into abbonamenti (utente, stripe_customer) values (?1, 'cus_1')`).bind(A).run();
    await expect(avviaProva(db, A)).resolves.toMatch(/Z$/);
  });
  it('senza utente: non_autenticato', async () => {
    await erroreDati(avviaProva(db, ''), 'non_autenticato');
  });
});

describe('account di test (Pro di prova)', () => {
  const segnaDiTest = (utente: string) => db.prepare('insert into account_test (utente) values (?1)').bind(utente).run();

  it('un utente normale non è un account di test: lettura null, modifica non_trovato e nessuna riga creata', async () => {
    expect(await leggiAccountTest(db, A)).toBeNull();
    await erroreDati(impostaProForzato(db, A, true), 'non_trovato');
    await erroreDati(impostaProForzato(db, A, false), 'non_trovato');
    expect(await conta(db, 'account_test')).toBe(0);
    expect(await leggiPiano(db, A)).toBe('free');
  });

  it('l\'account di test accende e spegne il proprio Pro forzato, con pro_attivo spento', async () => {
    await segnaDiTest(A);
    expect(await leggiAccountTest(db, A)).toEqual({ proForzato: false });
    const ora = new Date('2026-12-15T09:30:00.000Z');
    expect(await impostaProForzato(db, A, true, ora)).toEqual({ proForzato: true });
    expect(await leggiAccountTest(db, A)).toEqual({ proForzato: true });
    expect(await db.prepare('select aggiornato from account_test where utente = ?1').bind(A).first('aggiornato')).toBe(ora.toISOString());
    expect(await leggiProAttivo(db)).toBe(false);
    expect(await leggiPiano(db, A)).toBe('pro');
    expect(await leggiPiano(db, B)).toBe('free');
    expect(await impostaProForzato(db, A, false)).toEqual({ proForzato: false });
    expect(await leggiPiano(db, A)).toBe('free');
  });

  it('senza utente: non_autenticato', async () => {
    await erroreDati(impostaProForzato(db, '', true), 'non_autenticato');
  });

  it('l\'esportazione contiene la riga dell\'account di test, se esiste', async () => {
    expect((await esportaDati(db, A)).account_test).toBeNull();
    await segnaDiTest(A);
    await impostaProForzato(db, A, true, new Date('2026-12-15T09:30:00.000Z'));
    expect((await esportaDati(db, A)).account_test).toEqual({ pro_forzato: true, aggiornato: '2026-12-15T09:30:00.000Z' });
  });
});

describe('wallet', () => {
  it('normalizza gli indirizzi (spazi, EVM in minuscolo) e li mette in coda', async () => {
    const w = await aggiungiWalletSolaLettura(db, A, 'evm', `  ${EVM_1} `, 'Principale');
    expect(w).toMatchObject({ famiglia: 'evm', indirizzo: EVM_1.toLowerCase(), etichetta: 'Principale', stato: 'sola_lettura' });
    expect(w.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await conta(db, 'stato_indicizzatore', 'indirizzo = ?1', EVM_1.toLowerCase())).toBe(2);
  });
  it('rifiuta formati non validi e duplicati con codici noti all\'app', async () => {
    await erroreDati(aggiungiWalletSolaLettura(db, A, 'solana', 'non-un-indirizzo', null), 'input_non_valido');
    await erroreDati(aggiungiWalletSolaLettura(db, A, 'evm', '0x123', null), 'input_non_valido');
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    await erroreDati(aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null), 'wallet_duplicato');
  });
  it('limite_wallet con il massimo del piano: 2 nel Free, 20 nel Pro (REGOLE_PIANO)', async () => {
    for (let i = 0; i < REGOLE_PIANO.free.maxWallet; i++) await aggiungiWalletSolaLettura(db, A, 'evm', evm(i), null);
    const free = await erroreDati(aggiungiWalletSolaLettura(db, A, 'evm', evm(99), null), 'limite_wallet');
    expect(free.massimo).toBe(REGOLE_PIANO.free.maxWallet);
    await attivaPro(db, true);
    await rendiPro(db, A);
    for (let i = REGOLE_PIANO.free.maxWallet; i < REGOLE_PIANO.pro.maxWallet; i++) await aggiungiWalletSolaLettura(db, A, 'evm', evm(i), null);
    const pro = await erroreDati(aggiungiWalletSolaLettura(db, A, 'evm', evm(99), null), 'limite_wallet');
    expect(pro.massimo).toBe(REGOLE_PIANO.pro.maxWallet);
  });
  it('elenca in ordine di creazione, rinomina solo l\'etichetta e rimuove', async () => {
    const primo = await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_2, null);
    expect((await elencaWallet(db, A)).map((w) => w.indirizzo)).toEqual([SOL_1, SOL_2]);
    expect(await rinominaWallet(db, A, primo.id, 'Principale')).toBe(true);
    expect((await elencaWallet(db, A))[0]).toMatchObject({ etichetta: 'Principale', stato: 'sola_lettura' });
    await erroreDati(rinominaWallet(db, A, primo.id, 'x'.repeat(41)), 'input_non_valido');
    expect(await rimuoviWallet(db, A, primo.id)).toBe(true);
    expect(await rimuoviWallet(db, A, primo.id)).toBe(false);
    expect((await elencaWallet(db, A)).map((w) => w.indirizzo)).toEqual([SOL_2]);
  });
});

describe('movimenti e carte dell\'utente', () => {
  it('visibili solo per i wallet collegati; Free limitato agli ultimi 12 mesi', async () => {
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    await inserisciMovimento(db, { wallet: SOL_1, tx: 'recente' });
    await inserisciMovimento(db, { wallet: SOL_1, tx: 'vecchio', data: '2020-01-01T00:00:00.000Z' });
    await inserisciMovimento(db, { wallet: SOL_2, tx: 'altrui' });
    expect((await leggiMovimenti(db, A)).map((m) => m.tx)).toEqual(['recente']);
    await attivaPro(db, true);
    await rendiPro(db, A);
    expect((await leggiMovimenti(db, A)).map((m) => m.tx)).toEqual(['vecchio', 'recente']);
  });
  it('filtrano per periodo (dal incluso, al escluso) e restituiscono righe come PostgREST', async () => {
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    const giorni = ['2026-11-30T23:59:59.999Z', '2026-12-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z'];
    for (const [i, data] of giorni.entries()) await inserisciMovimento(db, { wallet: SOL_1, tx: `t${i}`, data });
    const righe = await leggiMovimenti(db, A, { dal: '2026-12-01T00:00:00Z', al: '2026-12-10T00:00:00.000Z' });
    expect(righe.map((m) => m.tx)).toEqual(['t1']);
    expect(righe[0]).toMatchObject({ chain: 'solana', indice_evento: 0, importo_micro: 1_000_000, stimato: false, carta_id: null });
  });
  it('rifiuta un periodo non valido', async () => {
    await erroreDati(leggiMovimenti(db, A, { dal: 'ieri' }), 'input_non_valido');
  });
  it('le carte dell\'utente sono quelle possedute dai suoi wallet, con i metadati già letti', async () => {
    await aggiungiWalletSolaLettura(db, A, 'evm', EVM_1, null);
    await inserisciCarta(db, { tokenId: '1', nome: 'Pikachu', proprietario: EVM_1 });
    await inserisciCarta(db, { tokenId: '2', nome: null, proprietario: EVM_1 });
    await inserisciCarta(db, { tokenId: '3', nome: 'Altrui', proprietario: evm(5) });
    const carte = await carteDellUtente(db, A);
    expect(carte.map((c) => c.token_id)).toEqual(['1', '2']);
    expect(carte[0]!.metadati).toEqual({});
  });
});

describe('dati pubblici', () => {
  it('cambi: dal giorno indicato con l\'ultimo precedente', async () => {
    for (const [g, v] of [['2026-11-27', 0.9], ['2026-11-28', 0.91], ['2026-12-01', 0.92], ['2026-12-02', 0.93]] as const) {
      await db.prepare('insert into cambi_eur (giorno, eur_per_usd) values (?1, ?2)').bind(g, v).run();
    }
    expect((await leggiCambi(db, '2026-11-30T10:00:00.000Z')).map((c) => c.giorno)).toEqual(['2026-11-28', '2026-12-01', '2026-12-02']);
    expect(await leggiCambi(db, new Date('2026-12-02T00:00:00Z'))).toEqual([
      { giorno: '2026-12-01', eur_per_usd: 0.92 },
      { giorno: '2026-12-02', eur_per_usd: 0.93 },
    ]);
    expect(await leggiCambi(db)).toHaveLength(4);
  });
  it('carta, passaggi dal più recente e carte con lo stesso certificato', async () => {
    const id = await inserisciCarta(db, { tokenId: '1', certificato: '12345678' });
    await inserisciCarta(db, { chain: 'solana', contratto: 'mint', tokenId: '1', certificato: '12345678' });
    for (const [tx, data] of [['t1', '2026-12-01T00:00:00.000Z'], ['t2', '2026-12-02T00:00:00.000Z']]) {
      await db.prepare(
        `insert into passaggi_carta (carta_id, chain, tx, indice_evento, data, a, tipo) values (?1, 'polygon', ?2, 0, ?3, '0xa', 'trasferimento_in')`,
      ).bind(id, tx, data).run();
    }
    expect(await leggiCarta(db, id)).toMatchObject({ id, certificato: '12345678', metadati: {} });
    expect(await leggiCarta(db, 999)).toBeNull();
    expect((await passaggiCarta(db, id)).map((p) => p.tx)).toEqual(['t2', 't1']);
    expect(await carteConCertificato(db, '12345678')).toHaveLength(2);
  });
  it('regole dei pack a pagine, dalla più recente, e regola attuale', async () => {
    for (let i = 0; i < 5; i++) {
      await db.prepare(
        `insert into regole_pack (piattaforma, pack_slug, nome, url_fonte, letto_il, hash, distribuzione) values ('courtyard', 'p', 'Pack', 'https://x', ?1, ?2, ?3)`,
      ).bind(`2026-12-0${i + 1}T00:00:00.000Z`, `h${i}`, JSON.stringify({ fasce: [{ minUsd: i, probabilita: 1 }] })).run();
    }
    expect((await leggiRegole(db)).map((r) => r.hash)).toEqual(['h4', 'h3', 'h2', 'h1', 'h0']);
    expect((await leggiRegole(db, { limite: 2, offset: 2 })).map((r) => r.hash)).toEqual(['h2', 'h1']);
    const attuale = await regolaAttuale(db, 'courtyard', 'p');
    expect(attuale).toMatchObject({ hash: 'h4', distribuzione: { fasce: [{ minUsd: 4, probabilita: 1 }] } });
    expect(await regolaAttuale(db, 'beezie', 'p')).toBeNull();
  });
  it('tariffe di ritiro: la più recente per piattaforma e paese', async () => {
    const tariffa = (piattaforma: string, dal: string, paese = 'IT') =>
      db.prepare(`insert into tariffe_ritiro (piattaforma, paese, spedizione_eur, fonte, valido_dal, origine_ue) values (?1, ?2, 10, 'https://f', ?3, 1)`)
        .bind(piattaforma, paese, dal).run();
    await tariffa('courtyard', '2026-01-01');
    await tariffa('courtyard', '2026-06-01');
    await tariffa('beezie', '2026-03-01');
    await tariffa('beezie', '2026-09-01', 'DE');
    const t = await leggiTariffe(db);
    expect(t.map((r) => [r.piattaforma, r.valido_dal])).toEqual([['courtyard', '2026-06-01'], ['beezie', '2026-03-01']]);
    expect(t[0]).toMatchObject({ origine_ue: true, iva_quota: 0.22 });
    expect(t[0]).not.toHaveProperty('ordine');
  });
  it('registro degli indirizzi con booleani', async () => {
    const r = await leggiIndirizzi(db);
    expect(r).toHaveLength(85);
    expect(r[0]!.verificato).toBe(false);
  });
});

describe('limiti di spesa', () => {
  it('Free: un limite mensile complessivo', async () => {
    const l = await creaLimite(db, A, MENSILE);
    expect(l).toMatchObject({ periodo: 'mese', piattaforma: null, importo_eur: 100, attivo: true, ultimo_avviso: null });
    await erroreDati(creaLimite(db, A, MENSILE), 'numero_limiti');
  });
  it('Free: niente limiti settimanali o per piattaforma, nemmeno modificando', async () => {
    await erroreDati(creaLimite(db, A, { ...MENSILE, periodo: 'settimana' }), 'limite_solo_pro');
    await erroreDati(creaLimite(db, A, { ...MENSILE, piattaforma: 'courtyard' }), 'limite_solo_pro');
    const l = await creaLimite(db, A, MENSILE);
    await erroreDati(aggiornaLimite(db, A, l.id, { ...MENSILE, periodo: 'giorno' }), 'limite_solo_pro');
  });
  it('Pro: fino a 50 limiti con periodi e piattaforme', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    for (let i = 0; i < REGOLE_PIANO.pro.maxLimiti; i++) await creaLimite(db, A, { ...MENSILE, periodo: 'settimana', piattaforma: 'beezie' });
    await erroreDati(creaLimite(db, A, MENSILE), 'numero_limiti');
    expect(await elencaLimiti(db, A)).toHaveLength(REGOLE_PIANO.pro.maxLimiti);
  });
  it('cambiare l\'importo azzera l\'ultimo avviso; importi fuori intervallo rifiutati', async () => {
    const l = await creaLimite(db, A, MENSILE);
    await db.prepare('update limiti set ultimo_avviso = ?1').bind(ADESSO()).run();
    expect(await aggiornaLimite(db, A, l.id, { ...MENSILE, importoEur: 200, attivo: false })).toBe(true);
    expect((await elencaLimiti(db, A))[0]).toMatchObject({ importo_eur: 200, attivo: false, ultimo_avviso: null });
    await erroreDati(aggiornaLimite(db, A, l.id, { ...MENSILE, importoEur: -1 }), 'input_non_valido');
    await erroreDati(aggiornaLimite(db, A, l.id, { ...MENSILE, importoEur: 1_000_001 }), 'input_non_valido');
  });
});

describe('preferenze e notifiche push', () => {
  it('preferenze: null finché non salvate, poi aggiornate', async () => {
    expect(await leggiPreferenze(db, A)).toBeNull();
    await salvaPreferenze(db, A, { lingua: 'en', consensoEmail: true, consensoPush: false });
    expect(await leggiPreferenze(db, A)).toMatchObject({ lingua: 'en', consenso_email: true, consenso_push: false });
    await salvaPreferenze(db, A, { lingua: 'it', consensoEmail: false, consensoPush: true });
    expect(await leggiPreferenze(db, A)).toMatchObject({ lingua: 'it', consenso_email: false, consenso_push: true });
  });
  it('iscrizioni push: upsert sull\'endpoint e rimozione', async () => {
    const endpoint = 'https://push.esempio/1';
    await salvaIscrizionePush(db, A, { endpoint, p256dh: 'k1', auth: 'a1' });
    await salvaIscrizionePush(db, A, { endpoint, p256dh: 'k2', auth: 'a2' });
    expect(await db.prepare('select p256dh, auth from iscrizioni_push').all()).toMatchObject({ results: [{ p256dh: 'k2', auth: 'a2' }] });
    await erroreDati(salvaIscrizionePush(db, A, { endpoint: 'http://non-sicuro', p256dh: 'k', auth: 'a' }), 'input_non_valido');
    expect(await rimuoviIscrizionePush(db, A, endpoint)).toBe(true);
    expect(await conta(db, 'iscrizioni_push')).toBe(0);
  });
});

describe('carte e pack seguiti', () => {
  it('Free: non se ne aggiungono; Pro sì; si tolgono in ogni piano', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await db.prepare(`insert into sorgenti_regole (url, piattaforma, pack_slug) values ('https://esempio/p', 'courtyard', 'p')`).run();
    await erroreDati(seguiCarta(db, A, carta), 'limite_solo_pro');
    await erroreDati(seguiPack(db, A, 'courtyard', 'p'), 'limite_solo_pro');
    await attivaPro(db, true);
    await rendiPro(db, A);
    await seguiCarta(db, A, carta);
    await seguiCarta(db, A, carta);
    await seguiPack(db, A, 'courtyard', 'p');
    expect(await elencaCarteSeguite(db, A)).toEqual([carta]);
    expect((await elencaPackSeguiti(db, A)).map((p) => p.pack_slug)).toEqual(['p']);
    await erroreDati(seguiCarta(db, A, 9999), 'input_non_valido');
    await attivaPro(db, false);
    expect(await smettiDiSeguireCarta(db, A, carta)).toBe(true);
  });
});

describe('esportazione e cancellazione dell\'account', () => {
  it('esporta solo i dati dell\'utente, senza id Stripe né chiavi push', async () => {
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    await aggiungiWalletSolaLettura(db, B, 'solana', SOL_2, null);
    await creaLimite(db, A, MENSILE);
    await creaLimite(db, B, MENSILE);
    await salvaPreferenze(db, A, { lingua: 'en', consensoEmail: true, consensoPush: false });
    await salvaIscrizionePush(db, A, { endpoint: 'https://push.esempio/a', p256dh: 'segreto', auth: 'segreto' });
    await db.prepare(`insert into abbonamenti (utente, stato, stripe_customer, stripe_subscription) values (?1, 'active', 'cus', 'sub')`).bind(A).run();
    await inserisciMovimento(db, { wallet: SOL_1, tx: 'mio' });
    await inserisciMovimento(db, { wallet: SOL_2, tx: 'altrui' });
    const ora = new Date('2026-12-14T00:00:00.000Z');
    const d = await esportaDati(db, A, ora);
    expect(d.esportato_il).toBe(ora.toISOString());
    expect(d.wallet.map((w) => w.indirizzo)).toEqual([SOL_1]);
    expect(d.limiti).toHaveLength(1);
    expect(d.preferenze).toMatchObject({ lingua: 'en', consenso_email: true });
    expect(d.abbonamento).toMatchObject({ stato: 'active', prova_usata: false });
    expect(JSON.stringify(d)).not.toMatch(/cus|sub"|segreto|push\.esempio/);
    expect(d.iscrizioni_push).toHaveLength(1);
    expect(d.movimenti.map((m) => m.tx)).toEqual(['mio']);
    expect(d.carte_seguite).toEqual([]);
    expect(d.pack_seguiti).toEqual([]);
  });
  it('un utente senza dati esporta elenchi vuoti', async () => {
    const d = await esportaDati(db, A);
    expect(d).toMatchObject({ wallet: [], limiti: [], preferenze: null, abbonamento: null, movimenti: [] });
  });
  it('la cancellazione dell\'account elimina i suoi dati', async () => {
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    expect(await eliminaAccount(db, A)).toBe(true);
    expect(await conta(db, 'wallet_utente', 'utente = ?1', A)).toBe(0);
    expect(await conta(db, '"user"', 'id = ?1', A)).toBe(0);
    expect(await eliminaAccount(db, A)).toBe(false);
  });
});

describe('funzioni di servizio', () => {
  it('consuma_richiesta: consente fino al massimo per finestra, poi riparte', async () => {
    const ora = new Date('2026-12-14T10:15:00.000Z');
    const esiti: boolean[] = [];
    for (let i = 0; i < 4; i++) esiti.push(await consumaRichiesta(db, 'hash-prova', 3, 3600, ora));
    expect(esiti).toEqual([true, true, true, false]);
    expect(await consumaRichiesta(db, 'altro-hash', 3, 3600, ora)).toBe(true);
    expect(await consumaRichiesta(db, 'hash-prova', 3, 3600, new Date('2026-12-14T11:00:00.000Z'))).toBe(true);
  });
  it('consuma_richiesta: elimina le finestre più vecchie di un giorno', async () => {
    await consumaRichiesta(db, 'k', 1, 60, new Date('2026-12-01T00:00:00.000Z'));
    await consumaRichiesta(db, 'k', 1, 60, new Date('2026-12-14T00:00:00.000Z'));
    expect(await conta(db, 'limiti_richieste')).toBe(1);
  });
  it('consuma_richiesta: rifiuta finestre oltre un giorno, che la pulizia cancellerebbe', async () => {
    await expect(consumaRichiesta(db, 'k', 1, 86_401)).rejects.toThrow(RangeError);
    await expect(consumaRichiesta(db, 'k', 1, 0)).rejects.toThrow(RangeError);
  });
  it('pulisci_nonce: elimina solo i nonce scaduti da più di un giorno', async () => {
    const nonce = (scade: string) =>
      db.prepare(`insert into nonce_firma (utente, famiglia, indirizzo, messaggio, scade) values (?1, 'solana', ?2, 'm', ?3)`).bind(A, SOL_1, scade).run();
    await nonce('2026-12-10T00:00:00.000Z');
    await nonce('2026-12-13T12:00:00.000Z');
    expect(await pulisciNonce(db, new Date('2026-12-14T10:00:00.000Z'))).toBe(1);
    expect(await conta(db, 'nonce_firma')).toBe(1);
  });
});
