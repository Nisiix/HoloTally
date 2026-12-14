/** Repository dei gestori delle API su D1: interfacce dichiarate in supabase/functions/<nome>/gestore.ts. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  aggiungiWalletSolaLettura,
  cachePsa,
  carteDaCertificato,
  contatoreRichieste,
  creaLimite,
  eliminaUtente,
  ErroreDati,
  leggiRegistro,
  repoAbbonamenti,
  repoAvvisi,
  repoNonce,
  repoPushProva,
  repoVerifica,
  repoWebhook,
  salvaIscrizionePush,
  salvaPreferenze,
} from '../src/dati/index.ts';
import { attivaPro, rendiPro } from './d1.ts';
import { A, B, conta, databaseConUtenti, EVM_1, evm, inserisciCarta, inserisciMovimento, SOL_1, SOL_2 } from './aiuti.ts';

let db: D1Database;

beforeEach(async () => {
  ({ db } = await databaseConUtenti());
});

describe('wallet verificati', () => {
  const nonce = (utente: string, indirizzo = SOL_1) =>
    repoNonce(db).creaNonce({ utente, famiglia: 'solana', indirizzo, messaggio: 'firma questo', scade: '2026-12-14T10:10:00.000Z' });

  it('crea e rilegge il nonce; lo si usa una volta sola', async () => {
    const id = await nonce(A);
    const repo = repoVerifica(db);
    expect(await repo.leggiNonce(id)).toEqual({
      id, utente: A, famiglia: 'solana', indirizzo: SOL_1, messaggio: 'firma questo', scade: '2026-12-14T10:10:00.000Z', usatoIl: null,
    });
    expect(await repo.leggiNonce('00000000-0000-4000-8000-000000000000')).toBeNull();
    expect(await repo.segnaUsato(id, '2026-12-14T10:01:00.000Z')).toBe(true);
    expect(await repo.segnaUsato(id, '2026-12-14T10:02:00.000Z')).toBe(false);
    expect((await repo.leggiNonce(id))!.usatoIl).toBe('2026-12-14T10:01:00.000Z');
  });

  it('promuove il wallet in sola lettura, tenendo l\'etichetta se non ne arriva una nuova', async () => {
    const w = await aggiungiWalletSolaLettura(db, A, 'evm', EVM_1, 'Mio');
    const salvato = await repoVerifica(db).salvaVerificato({ utente: A, famiglia: 'evm', indirizzo: EVM_1, etichetta: null });
    expect(salvato).toEqual({ id: w.id, famiglia: 'evm', indirizzo: EVM_1.toLowerCase(), etichetta: 'Mio', stato: 'verificato' });
    const rinominato = await repoVerifica(db).salvaVerificato({ utente: A, famiglia: 'evm', indirizzo: EVM_1, etichetta: 'Nuovo' });
    expect(rinominato.etichetta).toBe('Nuovo');
    expect(await conta(db, 'wallet_utente')).toBe(1);
  });

  it('inserisce un nuovo wallet verificato senza toccare quello di un altro utente', async () => {
    await aggiungiWalletSolaLettura(db, B, 'solana', SOL_1, null);
    const salvato = await repoVerifica(db).salvaVerificato({ utente: A, famiglia: 'solana', indirizzo: SOL_1, etichetta: null });
    expect(salvato.stato).toBe('verificato');
    expect(await db.prepare('select stato from wallet_utente where utente = ?1').bind(B).first('stato')).toBe('sola_lettura');
  });

  it('rispetta il limite del piano con il massimo nell\'errore', async () => {
    await aggiungiWalletSolaLettura(db, A, 'evm', evm(1), null);
    await aggiungiWalletSolaLettura(db, A, 'evm', evm(2), null);
    const e = await repoVerifica(db).salvaVerificato({ utente: A, famiglia: 'solana', indirizzo: SOL_2, etichetta: null }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreDati);
    expect(e).toMatchObject({ codice: 'limite_wallet', massimo: 2 });
  });
});

describe('dati pubblici e cache', () => {
  it('legge il registro nel formato di @holotally/core', async () => {
    const registro = await leggiRegistro(db)();
    expect(registro).toHaveLength(85);
    expect(registro[0]).toEqual({
      piattaforma: 'collector_crypt', chain: 'solana', indirizzo: SOL_2, ruolo: 'token_pagamento', validoDa: null, validoA: null,
      fonte: 'DATI-ONCHAIN.md, 14/12/2026 (da riverificare in Fase 0)',
    });
  });
  it('trova le carte di un certificato PSA', async () => {
    const id = await inserisciCarta(db, { tokenId: '1', nome: 'Charizard', certificato: '12345678' });
    expect(await carteDaCertificato(db)('PSA', '12345678')).toEqual([{ id, piattaforma: 'courtyard', nome: 'Charizard', voto: null }]);
    expect(await carteDaCertificato(db)('PSA', '999')).toEqual([]);
  });
  it('cache PSA: salva anche il "non trovato" e aggiorna', async () => {
    const cache = cachePsa(db);
    expect(await cache.leggi('12345678')).toBeNull();
    await cache.salva('12345678', null, '2026-12-14T10:00:00.000Z');
    expect(await cache.leggi('12345678')).toEqual({ certificato: null, lettoIl: '2026-12-14T10:00:00.000Z' });
    const certificato = {
      grader: 'PSA' as const, numero: '12345678', anno: '1999', marca: 'Pokemon', categoria: null, numeroCarta: '4', soggetto: 'Charizard',
      varieta: null, voto: '10', descrizioneVoto: 'GEM MT', popolazione: 100, popolazioneSuperiore: 0,
    };
    await cache.salva('12345678', certificato, '2026-12-15T10:00:00.000Z');
    expect(await cache.leggi('12345678')).toEqual({ certificato, lettoIl: '2026-12-15T10:00:00.000Z' });
  });
});

describe('abbonamenti e webhook Stripe', () => {
  it('salva il cliente e lo ritrova', async () => {
    await repoAbbonamenti(db).salvaCliente(A, 'cus_a');
    expect(await repoAbbonamenti(db).leggi(A)).toMatchObject({ stripeCustomer: 'cus_a', provaUsata: false, stato: null });
    expect(await repoWebhook(db).utenteDaCliente('cus_a')).toBe(A);
    expect(await repoWebhook(db).utenteDaCliente('cus_x')).toBeNull();
    expect(await repoAbbonamenti(db).leggi(B)).toBeNull();
  });
  it('aggiorna l\'abbonamento senza mai riportare a falso la prova usata', async () => {
    const webhook = repoWebhook(db);
    const dati = { stato: 'trialing', intervallo: 'mese' as const, scadenza: '2027-01-14T00:00:00Z', stripeCustomer: 'cus_a', stripeSubscription: 'sub_a' };
    await webhook.aggiornaAbbonamento(A, { ...dati, provaUsata: true });
    await webhook.aggiornaAbbonamento(A, { ...dati, stato: 'active', provaUsata: false });
    expect(await repoAbbonamenti(db).leggi(A)).toEqual({
      stato: 'active', intervallo: 'mese', scadenza: '2027-01-14T00:00:00.000Z', provaFino: null, provaUsata: true,
      stripeCustomer: 'cus_a', stripeSubscription: 'sub_a',
    });
  });
  it('elimina l\'utente e tutti i suoi dati', async () => {
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    await repoAbbonamenti(db).salvaCliente(A, 'cus_a');
    await eliminaUtente(db)(A);
    expect(await conta(db, 'abbonamenti')).toBe(0);
    expect(await conta(db, 'wallet_utente')).toBe(0);
  });
});

describe('avvisi e push', () => {
  it('legge limiti attivi, wallet, acquisti, preferenze ed email per il calcolo degli avvisi', async () => {
    const attivo = await creaLimite(db, A, { periodo: 'mese', piattaforma: null, importoEur: 100.5, canale: 'push', attivo: true });
    await creaLimite(db, B, { periodo: 'mese', piattaforma: null, importoEur: 10, canale: 'email', attivo: false });
    const repo = repoAvvisi(db);
    expect(await repo.limitiAttivi()).toEqual([
      { id: attivo.id, utente: A, periodo: 'mese', piattaforma: null, importoEur: 100.5, canale: 'push', attivo: true, ultimoAvviso: null },
    ]);
    await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, null);
    expect(await repo.walletDegliUtenti([A, B])).toEqual([{ utente: A, indirizzo: SOL_1 }]);
    expect(await repo.walletDegliUtenti([])).toEqual([]);
    await inserisciMovimento(db, { wallet: SOL_1, tx: 'vecchio', data: '2026-11-01T00:00:00.000Z' });
    await inserisciMovimento(db, { wallet: SOL_1, tx: 'nuovo', data: '2026-12-05T00:00:00.000Z' });
    await inserisciMovimento(db, { wallet: SOL_1, tx: 'buyback', data: '2026-12-05T00:00:00.000Z', tipo: 'buyback' });
    // Più di 100 indirizzi in un solo parametro JSON: nessun limite di parametri di D1.
    const indirizzi = [SOL_1, ...Array.from({ length: 150 }, (_, i) => evm(i))];
    expect(await repo.acquistiDal(indirizzi, new Date('2026-12-01T00:00:00Z'))).toEqual([{
      chain: 'solana', tx: 'nuovo', indiceEvento: 0, data: '2026-12-05T00:00:00.000Z', wallet: SOL_1, piattaforma: 'collector_crypt',
      tipo: 'acquisto_pack', importoMicro: 1_000_000, token: 'USDC', stimato: false,
    }]);
    await salvaPreferenze(db, A, { lingua: 'en', consensoEmail: false, consensoPush: true });
    expect(await repo.preferenze([A, B])).toEqual(new Map([[A, { lingua: 'en', consensoEmail: false, consensoPush: true }]]));
    expect(await repo.emailUtente(A)).toBe(`${A}@esempio.it`);
    expect(await repo.emailUtente('nessuno')).toBeNull();
  });
  it('cambi dal giorno indicato o, se mancano, l\'ultimo disponibile', async () => {
    await db.prepare(`insert into cambi_eur (giorno, eur_per_usd) values ('2026-11-01', 0.9), ('2026-12-02', 0.92)`).run();
    const repo = repoAvvisi(db);
    expect(await repo.cambiDal(new Date('2026-12-01T00:00:00Z'))).toEqual(new Map([['2026-12-02', 0.92]]));
    expect(await repo.cambiDal(new Date('2026-12-10T00:00:00Z'))).toEqual(new Map([['2026-12-02', 0.92]]));
  });
  it('segna l\'avviso inviato, anche su un limite settimanale di un Pro scaduto', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    const limite = await creaLimite(db, A, { periodo: 'settimana', piattaforma: null, importoEur: 1, canale: 'email', attivo: true });
    await attivaPro(db, false);
    await repoAvvisi(db).segnaAvvisato(limite.id, '2026-12-14T10:00:00.000Z');
    expect(await db.prepare('select ultimo_avviso from limiti').first('ultimo_avviso')).toBe('2026-12-14T10:00:00.000Z');
  });
  it('iscrizioni push dell\'utente, eliminazione e lingua (italiano se mancano le preferenze)', async () => {
    await salvaIscrizionePush(db, A, { endpoint: 'https://push.esempio/a', p256dh: 'k', auth: 'a' });
    await salvaIscrizionePush(db, B, { endpoint: 'https://push.esempio/b', p256dh: 'k', auth: 'a' });
    const repo = repoPushProva(db);
    const iscrizioni = await repo.iscrizioniPush(A);
    expect(iscrizioni).toEqual([{ id: expect.any(String), endpoint: 'https://push.esempio/a', p256dh: 'k', auth: 'a' }]);
    await repo.eliminaIscrizione(iscrizioni[0]!.id);
    expect(await repo.iscrizioniPush(A)).toEqual([]);
    expect(await repo.iscrizioniPush(B)).toHaveLength(1);
    expect(await repo.lingua(A)).toBe('it');
    await salvaPreferenze(db, A, { lingua: 'en', consensoEmail: false, consensoPush: false });
    expect(await repo.lingua(A)).toBe('en');
  });
});

describe('contatore delle richieste', () => {
  it('ha l\'interfaccia ContatoreRichieste dei gestori', async () => {
    const contatore = contatoreRichieste(db);
    expect(await contatore.consuma('k', 1, 3600)).toBe(true);
    expect(await contatore.consuma('k', 1, 3600)).toBe(false);
  });
});
