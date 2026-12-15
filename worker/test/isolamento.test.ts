/**
 * Isolamento tra utenti: al posto della RLS ogni funzione filtra per l'utente autenticato.
 * L'utente A non deve poter leggere, modificare o eliminare le righe dell'utente B.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  aggiornaLimite,
  aggiungiWalletSolaLettura,
  avviaProva,
  carteDellUtente,
  creaLimite,
  elencaCarteSeguite,
  elencaLimiti,
  elencaPackSeguiti,
  elencaWallet,
  eliminaLimite,
  ErroreDati,
  esportaDati,
  impostaProForzato,
  leggiAbbonamento,
  leggiAccountTest,
  leggiMovimenti,
  leggiPiano,
  leggiPreferenze,
  rimuoviIscrizionePush,
  rimuoviWallet,
  rinominaWallet,
  salvaIscrizionePush,
  salvaPreferenze,
  smettiDiSeguireCarta,
  smettiDiSeguirePack,
  aggiornaCartaRitiro,
  confrontoCartaRitiro,
  elencaCarteRitiro,
  elencaCarteSeguiteDettaglio,
  eliminaCartaRitiro,
  impostaSogliaCarta,
  leggiCartaRitiro,
  salvaCartaRitiro,
  seguiCarta,
  seguiPack,
  type RigaLimite,
  type RigaWallet,
} from '../src/dati/index.ts';
import { attivaPro, rendiPro } from './d1.ts';
import { A, B, conta, databaseConUtenti, EVM_1, inserisciCarta, inserisciMovimento, inserisciRegola, SOL_1, SOL_2 } from './aiuti.ts';

let db: D1Database;
let walletB: RigaWallet;
let limiteB: RigaLimite;
const ENDPOINT_B = 'https://push.esempio/b';

beforeEach(async () => {
  ({ db } = await databaseConUtenti());
  await aggiungiWalletSolaLettura(db, A, 'solana', SOL_1, 'di A');
  walletB = await aggiungiWalletSolaLettura(db, B, 'solana', SOL_2, 'di B');
  limiteB = await creaLimite(db, B, { periodo: 'mese', piattaforma: null, importoEur: 50, canale: 'email', attivo: true });
  await salvaPreferenze(db, B, { lingua: 'en', consensoEmail: true, consensoPush: true });
  await salvaIscrizionePush(db, B, { endpoint: ENDPOINT_B, p256dh: 'chiave-b', auth: 'auth-b' });
  await inserisciMovimento(db, { wallet: SOL_1, tx: 'di-a' });
  await inserisciMovimento(db, { wallet: SOL_2, tx: 'di-b' });
});

describe('isolamento tra utenti', () => {
  it('wallet: A non vede, non rinomina e non elimina quelli di B', async () => {
    expect((await elencaWallet(db, A)).map((w) => w.indirizzo)).toEqual([SOL_1]);
    expect(await rinominaWallet(db, A, walletB.id, 'rubato')).toBe(false);
    expect(await rimuoviWallet(db, A, walletB.id)).toBe(false);
    expect(await elencaWallet(db, B)).toEqual([walletB]);
  });

  it('limiti: A non vede, non modifica e non elimina quelli di B', async () => {
    expect(await elencaLimiti(db, A)).toEqual([]);
    expect(await aggiornaLimite(db, A, limiteB.id, { periodo: 'mese', piattaforma: null, importoEur: 1, canale: 'push', attivo: false })).toBe(false);
    expect(await eliminaLimite(db, A, limiteB.id)).toBe(false);
    expect(await elencaLimiti(db, B)).toEqual([limiteB]);
    // Il limite di B non conta nel limite di A.
    await expect(creaLimite(db, A, { periodo: 'mese', piattaforma: null, importoEur: 10, canale: 'email', attivo: true })).resolves.toBeTruthy();
  });

  it('preferenze: A non legge né modifica quelle di B', async () => {
    expect(await leggiPreferenze(db, A)).toBeNull();
    await salvaPreferenze(db, A, { lingua: 'it', consensoEmail: false, consensoPush: false });
    expect(await leggiPreferenze(db, B)).toMatchObject({ lingua: 'en', consenso_email: true, consenso_push: true });
  });

  it('notifiche push: A non sovrascrive né elimina l\'iscrizione di B', async () => {
    const e = await salvaIscrizionePush(db, A, { endpoint: ENDPOINT_B, p256dh: 'chiave-a', auth: 'auth-a' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreDati);
    expect((e as ErroreDati).codice).toBe('non_autenticato');
    expect(await rimuoviIscrizionePush(db, A, ENDPOINT_B)).toBe(false);
    const riga = await db.prepare('select utente, p256dh, auth from iscrizioni_push where endpoint = ?1').bind(ENDPOINT_B).first();
    expect(riga).toEqual({ utente: B, p256dh: 'chiave-b', auth: 'auth-b' });
  });

  it('movimenti: A vede solo quelli dei propri wallet, in ogni periodo e piano', async () => {
    expect((await leggiMovimenti(db, A)).map((m) => m.tx)).toEqual(['di-a']);
    expect((await leggiMovimenti(db, A, { dal: '2000-01-01T00:00:00.000Z', al: '2999-01-01T00:00:00.000Z' })).map((m) => m.tx)).toEqual(['di-a']);
    await attivaPro(db, true);
    await rendiPro(db, A);
    expect((await leggiMovimenti(db, A)).map((m) => m.tx)).toEqual(['di-a']);
  });

  it('carte: A vede solo quelle possedute dai propri wallet', async () => {
    await aggiungiWalletSolaLettura(db, B, 'evm', EVM_1, null);
    await inserisciCarta(db, { tokenId: '1', proprietario: EVM_1 });
    expect(await carteDellUtente(db, A)).toEqual([]);
    expect(await carteDellUtente(db, B)).toHaveLength(1);
  });

  it('abbonamento e piano: quelli di B non si leggono né si toccano da A', async () => {
    await attivaPro(db, true);
    await rendiPro(db, B);
    expect(await leggiAbbonamento(db, A)).toBeNull();
    expect(await leggiPiano(db, A)).toBe('free');
    await avviaProva(db, A);
    expect(await leggiAbbonamento(db, B)).toMatchObject({ stato: 'active', prova_usata: false, prova_fino: null });
  });

  it('account di test: A non legge né cambia il Pro forzato di B, e non diventa account di test', async () => {
    await db.prepare('insert into account_test (utente, pro_forzato) values (?1, 1)').bind(B).run();
    expect(await leggiAccountTest(db, A)).toBeNull();
    await expect(impostaProForzato(db, A, false)).rejects.toMatchObject({ codice: 'non_trovato' });
    expect(await leggiAccountTest(db, B)).toEqual({ proForzato: true });
    expect(await conta(db, 'account_test', 'utente = ?1', A)).toBe(0);
    expect(await leggiPiano(db, A)).toBe('free');
    expect(await leggiPiano(db, B)).toBe('pro');
    expect((await esportaDati(db, A)).account_test).toBeNull();
    // E viceversa: il Pro forzato di A, se A fosse di test, non tocca B.
    await db.prepare('insert into account_test (utente) values (?1)').bind(A).run();
    await impostaProForzato(db, A, true);
    await impostaProForzato(db, B, false);
    expect(await leggiAccountTest(db, A)).toEqual({ proForzato: true });
    expect(await leggiAccountTest(db, B)).toEqual({ proForzato: false });
  });

  it('carte e pack seguiti: A non toglie quelli di B', async () => {
    const carta = await inserisciCarta(db, { tokenId: '9' });
    await db.batch([
      db.prepare('insert into carte_seguite (utente, carta_id) values (?1, ?2)').bind(B, carta),
      db.prepare(`insert into pack_seguiti (utente, piattaforma, pack_slug) values (?1, 'courtyard', 'p')`).bind(B),
    ]);
    expect(await elencaCarteSeguite(db, A)).toEqual([]);
    expect(await elencaPackSeguiti(db, A)).toEqual([]);
    expect(await smettiDiSeguireCarta(db, A, carta)).toBe(false);
    expect(await smettiDiSeguirePack(db, A, 'courtyard', 'p')).toBe(false);
    expect(await elencaCarteSeguite(db, B)).toEqual([carta]);
  });

  it('carte seguite (Pro): A non vede il dettaglio né cambia la soglia di quelle di B', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    await rendiPro(db, B);
    const carta = await inserisciCarta(db, { tokenId: '9', certificato: '1' });
    await seguiCarta(db, B, carta, 30);
    expect(await elencaCarteSeguiteDettaglio(db, A)).toEqual([]);
    expect(await elencaCarteSeguiteDettaglio(db, A, new Date(), carta)).toEqual([]);
    expect(await impostaSogliaCarta(db, A, carta, 50)).toBe(false);
    expect((await elencaCarteSeguiteDettaglio(db, B))[0]?.soglia_differenza_pct).toBe(30);
    // I seguiti di B non contano nel massimo di A.
    await expect(seguiCarta(db, A, carta)).resolves.toBeUndefined();
  });

  it('pack seguiti (Pro): l\'elenco di A non contiene quelli di B', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    await rendiPro(db, B);
    await inserisciRegola(db, { packSlug: 'base', hash: 'h', lettoIl: '2026-12-01T00:00:00.000Z' });
    await seguiPack(db, B, 'courtyard', 'base');
    expect(await elencaPackSeguiti(db, A)).toEqual([]);
    expect(await elencaPackSeguiti(db, A, { piattaforma: 'courtyard', packSlug: 'base' })).toEqual([]);
    expect(await smettiDiSeguirePack(db, A, 'courtyard', 'base')).toBe(false);
    expect(await elencaPackSeguiti(db, B)).toHaveLength(1);
  });

  it('carte salvate per il ritiro: A non legge, modifica, confronta né elimina quelle di B', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    await rendiPro(db, B);
    const diB = await salvaCartaRitiro(db, B, { cartaId: null, etichetta: 'di B', valoreEur: 10 });
    expect(await elencaCarteRitiro(db, A)).toEqual([]);
    expect(await leggiCartaRitiro(db, A, diB.id)).toBeNull();
    expect(await aggiornaCartaRitiro(db, A, diB.id, { cartaId: null, etichetta: 'rubata', valoreEur: 1 })).toBe(false);
    expect(await confrontoCartaRitiro(db, A, diB.id)).toBeNull();
    expect(await eliminaCartaRitiro(db, A, diB.id)).toBe(false);
    expect(await elencaCarteRitiro(db, B)).toEqual([diB]);
  });

  it('esportazione: nessun dato di B in quella di A', async () => {
    const testo = JSON.stringify(await esportaDati(db, A));
    for (const valore of [SOL_2, 'di-b', 'di B', limiteB.id, walletB.id]) expect(testo).not.toContain(valore);
  });

  it('stesso indirizzo seguito da due utenti: movimenti condivisi, wallet separati', async () => {
    const wA = await aggiungiWalletSolaLettura(db, A, 'solana', SOL_2, null);
    expect((await leggiMovimenti(db, A)).map((m) => m.tx)).toEqual(['di-a', 'di-b']);
    expect(await rimuoviWallet(db, A, wA.id)).toBe(true);
    expect(await conta(db, 'wallet_utente', 'utente = ?1 and indirizzo = ?2', B, SOL_2)).toBe(1);
    expect((await leggiMovimenti(db, B)).map((m) => m.tx)).toEqual(['di-b']);
  });
});
