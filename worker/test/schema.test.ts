/**
 * Schema e trigger su D1 (worker/migrations, unica fonte dello schema): vincoli, trigger e viste,
 * più i controlli propri di SQLite (formato degli istanti, tabelle di Better Auth, cascata).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { pianoEffettivo, REGOLE_PIANO, SOGLIA_DIFFERENZA_PCT } from '@holotally/core';
import { attivaPro, creaUtente, rendiPro } from './d1.ts';
import { A, ADESSO, B, conta, databaseConUtenti, EVM_1, inserisciCarta, inserisciMovimento, SOL_1, SOL_2 } from './aiuti.ts';

let db: D1Database;

beforeEach(async () => {
  ({ db } = await databaseConUtenti());
});

const inserisciWallet = (utente: string, famiglia: string, indirizzo: string) =>
  db.prepare('insert into wallet_utente (utente, famiglia, indirizzo) values (?1, ?2, ?3)').bind(utente, famiglia, indirizzo).run();

const inserisciLimite = (utente: string, periodo = 'mese', piattaforma: string | null = null) =>
  db.prepare('insert into limiti (utente, periodo, piattaforma, importo_eur) values (?1, ?2, ?3, 100) returning id').bind(utente, periodo, piattaforma)
    .first<string>('id');

describe('migrazioni', () => {
  it('caricano il registro degli indirizzi, tutto da riverificare', async () => {
    expect(await conta(db, 'indirizzi_piattaforma')).toBe(85);
    expect(await conta(db, 'indirizzi_piattaforma', 'verificato = 1')).toBe(0);
  });
  it('salvano gli indirizzi EVM del registro in minuscolo', async () => {
    expect(await conta(db, 'indirizzi_piattaforma', `chain <> 'solana' and indirizzo <> lower(indirizzo)`)).toBe(0);
  });
  it('partono con il Pro spento', async () => {
    expect(await db.prepare(`select valore from impostazioni where chiave = 'pro_attivo'`).first('valore')).toBe('false');
  });
  it('creano le tabelle di Better Auth con le colonne della versione 1.7', async () => {
    const attese: Record<string, string[]> = {
      user: ['id', 'name', 'email', 'emailVerified', 'image', 'createdAt', 'updatedAt'],
      session: ['id', 'expiresAt', 'token', 'createdAt', 'updatedAt', 'ipAddress', 'userAgent', 'userId'],
      account: ['id', 'accountId', 'providerId', 'userId', 'accessToken', 'refreshToken', 'idToken', 'accessTokenExpiresAt',
        'refreshTokenExpiresAt', 'scope', 'password', 'createdAt', 'updatedAt'],
      verification: ['id', 'identifier', 'value', 'expiresAt', 'createdAt', 'updatedAt'],
    };
    for (const [tabella, colonne] of Object.entries(attese)) {
      const { results } = await db.prepare('select name from pragma_table_info(?1)').bind(tabella).all<{ name: string }>();
      expect(results.map((r) => r.name)).toEqual(colonne);
    }
  });
  it('rifiutano istanti fuori dal formato canonico (confronti tra stringhe corretti)', async () => {
    await expect(inserisciMovimento(db, { wallet: SOL_1, data: '2026-12-01T00:00:00Z' })).rejects.toThrow(/CHECK constraint failed/);
    await expect(inserisciMovimento(db, { wallet: SOL_1, data: '2026-12-01T01:00:00.000+01:00' })).rejects.toThrow(/CHECK/);
    await expect(inserisciMovimento(db, { wallet: SOL_1, data: '2026-12-01T00:00:00.000Z' })).resolves.toBeUndefined();
  });
});

describe('wallet degli utenti', () => {
  it('rifiutano formati non validi o non canonici', async () => {
    await expect(inserisciWallet(A, 'solana', 'non-un-indirizzo')).rejects.toThrow(/CHECK/);
    await expect(inserisciWallet(A, 'evm', '0x123')).rejects.toThrow(/CHECK/);
    await expect(inserisciWallet(A, 'evm', EVM_1)).rejects.toThrow(/CHECK/);
    await expect(inserisciWallet(A, 'solana', ` ${SOL_1}`)).rejects.toThrow(/CHECK/);
    await expect(inserisciWallet(A, 'evm', EVM_1.toLowerCase())).resolves.toBeTruthy();
  });
  it('un wallet EVM entra in coda su Polygon e Base, uno Solana su Solana', async () => {
    await inserisciWallet(A, 'evm', EVM_1.toLowerCase());
    await inserisciWallet(A, 'solana', SOL_1);
    const { results } = await db.prepare('select chain from stato_indicizzatore order by chain').all<{ chain: string }>();
    expect(results.map((r) => r.chain)).toEqual(['base', 'polygon', 'solana']);
  });
  it('un indirizzo già in coda anticipa la prossima lettura, senza mai posticiparla', async () => {
    await inserisciWallet(A, 'solana', SOL_1);
    await db.prepare(`update stato_indicizzatore set prossima_lettura = '2099-01-01T00:00:00.000Z'`).run();
    await inserisciWallet(B, 'solana', SOL_1);
    const prossima = await db.prepare('select prossima_lettura from stato_indicizzatore').first<string>('prossima_lettura');
    expect(prossima! <= ADESSO()).toBe(true);
    await db.prepare(`update stato_indicizzatore set prossima_lettura = '2000-01-01T00:00:00.000Z'`).run();
    await db.prepare('delete from wallet_utente where utente = ?1').bind(B).run();
    await inserisciWallet(B, 'solana', SOL_1);
    expect(await db.prepare('select prossima_lettura from stato_indicizzatore').first('prossima_lettura')).toBe('2000-01-01T00:00:00.000Z');
  });
  it('trigger limite_wallet: Free al massimo 2, Pro oltre', async () => {
    await inserisciWallet(A, 'solana', SOL_1);
    await inserisciWallet(A, 'solana', SOL_2);
    await expect(inserisciWallet(A, 'evm', EVM_1.toLowerCase())).rejects.toThrow(/limite_wallet/);
    await attivaPro(db, true);
    await rendiPro(db, A);
    await expect(inserisciWallet(A, 'evm', EVM_1.toLowerCase())).resolves.toBeTruthy();
  });
  it('lo stesso indirizzo non conta nel limite: fallisce sul vincolo unique', async () => {
    await inserisciWallet(A, 'solana', SOL_1);
    await inserisciWallet(A, 'solana', SOL_2);
    await expect(inserisciWallet(A, 'solana', SOL_1)).rejects.toThrow(/UNIQUE constraint failed/);
  });
  it('etichetta di al massimo 40 caratteri', async () => {
    await inserisciWallet(A, 'solana', SOL_1);
    await expect(db.prepare('update wallet_utente set etichetta = ?1').bind('x'.repeat(41)).run()).rejects.toThrow(/CHECK/);
    await expect(db.prepare('update wallet_utente set etichetta = ?1').bind('è'.repeat(40)).run()).resolves.toBeTruthy();
  });
});

describe('movimenti', () => {
  it('la stessa transazione non si duplica', async () => {
    await inserisciMovimento(db, { wallet: SOL_1 });
    await expect(inserisciMovimento(db, { wallet: SOL_1 })).rejects.toThrow(/UNIQUE constraint failed/);
    await expect(inserisciMovimento(db, { wallet: SOL_2 })).resolves.toBeUndefined();
    await expect(inserisciMovimento(db, { wallet: SOL_1, indice: 1 })).resolves.toBeUndefined();
  });
  it('l\'eliminazione di una carta lascia il movimento senza carta', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await inserisciMovimento(db, { wallet: SOL_1, cartaId: carta });
    await db.prepare('delete from carte where id = ?1').bind(carta).run();
    expect(await db.prepare('select carta_id from movimenti').first('carta_id')).toBeNull();
  });
});

describe('limiti di spesa', () => {
  it('trigger numero_limiti: Free un limite mensile complessivo', async () => {
    await inserisciLimite(A);
    await expect(inserisciLimite(A)).rejects.toThrow(/numero_limiti/);
    await expect(inserisciLimite(B)).resolves.toBeTruthy();
  });
  it('trigger limite_solo_pro: Free niente limiti settimanali o per piattaforma, nemmeno modificando', async () => {
    await expect(inserisciLimite(A, 'settimana')).rejects.toThrow(/limite_solo_pro/);
    await expect(inserisciLimite(A, 'mese', 'courtyard')).rejects.toThrow(/limite_solo_pro/);
    await inserisciLimite(A);
    await expect(db.prepare(`update limiti set periodo = 'giorno'`).run()).rejects.toThrow(/limite_solo_pro/);
    await expect(db.prepare(`update limiti set piattaforma = 'beezie'`).run()).rejects.toThrow(/limite_solo_pro/);
  });
  it('Pro: periodi e piattaforme, fino a 50 limiti', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    for (let i = 0; i < 50; i++) await inserisciLimite(A, i % 2 ? 'giorno' : 'settimana', 'courtyard');
    await expect(inserisciLimite(A)).rejects.toThrow(/numero_limiti/);
  });
  it('cambiare l\'importo o il periodo azzera l\'ultimo avviso, cambiare il canale no', async () => {
    const id = await inserisciLimite(A);
    const avvisa = () => db.prepare('update limiti set ultimo_avviso = ?1 where id = ?2').bind(ADESSO(), id).run();
    const ultimo = () => db.prepare('select ultimo_avviso from limiti where id = ?1').bind(id).first('ultimo_avviso');
    await avvisa();
    await db.prepare(`update limiti set canale = 'push'`).run();
    expect(await ultimo()).not.toBeNull();
    await db.prepare('update limiti set importo_eur = 200').run();
    expect(await ultimo()).toBeNull();
    await avvisa();
    await db.prepare('update limiti set importo_eur = 200').run();
    expect(await ultimo()).not.toBeNull();
  });
  it('gli avvisi aggiornano ultimo_avviso anche su un limite settimanale rimasto da un Pro scaduto', async () => {
    await attivaPro(db, true);
    await rendiPro(db, A);
    const id = await inserisciLimite(A, 'settimana');
    await attivaPro(db, false);
    await expect(db.prepare('update limiti set ultimo_avviso = ?1 where id = ?2').bind(ADESSO(), id).run()).resolves.toBeTruthy();
  });
});

describe('proprietario delle carte', () => {
  it('segue il passaggio più recente e salva gli EVM in minuscolo', async () => {
    const id = await inserisciCarta(db, { tokenId: '1' });
    const passaggio = (tx: string, data: string, a: string, indice = 0) =>
      db.prepare(
        `insert into passaggi_carta (carta_id, chain, tx, indice_evento, data, a, tipo) values (?1, 'polygon', ?2, ?3, ?4, ?5, 'trasferimento_in')`,
      ).bind(id, tx, indice, data, a).run();
    const proprietario = () => db.prepare('select proprietario from carte where id = ?1').bind(id).first('proprietario');
    await passaggio('t2', '2026-12-02T00:00:00.000Z', '0xBBBB000000000000000000000000000000000000');
    await passaggio('t1', '2026-12-01T00:00:00.000Z', '0xAAAA000000000000000000000000000000000000');
    expect(await proprietario()).toBe('0xbbbb000000000000000000000000000000000000');
    // A parità di data vince l'indice dell'evento più alto.
    await passaggio('t3', '2026-12-02T00:00:00.000Z', '0xCCCC000000000000000000000000000000000000', 1);
    expect(await proprietario()).toBe('0xcccc000000000000000000000000000000000000');
  });
  it('una modifica del passaggio più recente aggiorna il proprietario', async () => {
    const id = await inserisciCarta(db, { tokenId: '1' });
    await db.prepare(
      `insert into passaggi_carta (carta_id, chain, tx, indice_evento, data, a, tipo) values (?1, 'polygon', 't', 0, ?2, '0xaa', 'trasferimento_in')`,
    ).bind(id, ADESSO()).run();
    await db.prepare(`update passaggi_carta set a = '0xBB'`).run();
    expect(await db.prepare('select proprietario from carte').first('proprietario')).toBe('0xbb');
  });
  it('normalizza il proprietario EVM scritto sulla carta, non quello Solana', async () => {
    const evm = await inserisciCarta(db, { tokenId: '1', proprietario: '0xABCD' });
    const sol = await inserisciCarta(db, { chain: 'solana', tokenId: '2', proprietario: SOL_1 });
    const leggi = (id: number) => db.prepare('select proprietario from carte where id = ?1').bind(id).first('proprietario');
    expect(await leggi(evm)).toBe('0xabcd');
    expect(await leggi(sol)).toBe(SOL_1);
    await db.prepare(`update carte set proprietario = '0xEF' where id = ?1`).bind(evm).run();
    expect(await leggi(evm)).toBe('0xef');
  });
});

describe('piano degli utenti (vista piano_utenti)', () => {
  const casi = [
    { nome: 'senza abbonamento', riga: null },
    { nome: 'prova in corso', riga: { stato: null, scadenza: null, prova_fino: '2999-01-01T00:00:00.000Z' } },
    { nome: 'prova finita', riga: { stato: null, scadenza: null, prova_fino: '2000-01-01T00:00:00.000Z' } },
    { nome: 'attivo senza scadenza', riga: { stato: 'active', scadenza: null, prova_fino: null } },
    { nome: 'trialing non scaduto', riga: { stato: 'trialing', scadenza: '2999-01-01T00:00:00.000Z', prova_fino: null } },
    { nome: 'attivo scaduto', riga: { stato: 'active', scadenza: '2000-01-01T00:00:00.000Z', prova_fino: null } },
    { nome: 'annullato', riga: { stato: 'canceled', scadenza: '2999-01-01T00:00:00.000Z', prova_fino: null } },
  ];
  // Account di test: nessuna riga in account_test, riga con il Pro forzato spento, riga con il Pro forzato acceso.
  const test = [null, 0, 1] as const;
  for (const proAttivo of [false, true]) {
    for (const forzato of test) {
      for (const caso of casi) {
        const nomeTest = forzato === null ? 'utente normale' : `account di test, Pro forzato ${forzato ? 'acceso' : 'spento'}`;
        it(`coincide con pianoEffettivo di @holotally/core: ${caso.nome}, Pro ${proAttivo ? 'attivo' : 'spento'}, ${nomeTest}`, async () => {
          await attivaPro(db, proAttivo);
          if (caso.riga) {
            await db.prepare('insert into abbonamenti (utente, stato, scadenza, prova_fino) values (?1, ?2, ?3, ?4)')
              .bind(A, caso.riga.stato, caso.riga.scadenza, caso.riga.prova_fino).run();
          }
          if (forzato !== null) await db.prepare('insert into account_test (utente, pro_forzato) values (?1, ?2)').bind(A, forzato).run();
          const piano = await db.prepare('select piano from piano_utenti where user_id = ?1').bind(A).first('piano');
          const atteso = pianoEffettivo(
            caso.riga ? { stato: caso.riga.stato, scadenza: caso.riga.scadenza, provaFino: caso.riga.prova_fino } : null,
            new Date(),
            proAttivo,
            forzato === 1,
          );
          expect(piano).toBe(atteso);
          // Il Pro forzato di A non cambia mai il piano di B.
          expect(await db.prepare('select piano from piano_utenti where user_id = ?1').bind(B).first('piano')).toBe('free');
        });
      }
    }
  }
});

describe('account di test (0005)', () => {
  const segna = (utente: string, forzato: unknown = 0) =>
    db.prepare('insert into account_test (utente, pro_forzato) values (?1, ?2)').bind(utente, forzato).run();

  it('vincoli: pro_forzato 0 o 1, istante canonico, utente esistente, una riga per utente', async () => {
    await expect(segna(A, 2)).rejects.toThrow(/CHECK/);
    await expect(segna(A, 'sì')).rejects.toThrow(/cannot store/);
    await expect(segna('utente-inesistente')).rejects.toThrow(/FOREIGN KEY/);
    await expect(
      db.prepare(`insert into account_test (utente, aggiornato) values (?1, '2026-12-15T10:00:00Z')`).bind(A).run(),
    ).rejects.toThrow(/CHECK/);
    await segna(A);
    await expect(segna(A)).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
    const riga = await db.prepare('select pro_forzato, aggiornato from account_test where utente = ?1').bind(A).first<Record<string, unknown>>();
    expect(riga).toMatchObject({ pro_forzato: 0 });
    expect(String(riga!.aggiornato)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('la vista ricreata resta letta dai trigger: con il Pro forzato valgono i massimi Pro anche con pro_attivo spento', async () => {
    await attivaPro(db, false);
    await segna(A, 1);
    await inserisciWallet(A, 'solana', SOL_1);
    await inserisciWallet(A, 'solana', SOL_2);
    await expect(inserisciWallet(A, 'evm', EVM_1.toLowerCase())).resolves.toBeTruthy();
    await expect(inserisciLimite(A, 'settimana', 'courtyard')).resolves.toBeTruthy();
    // B resta nel Free.
    await inserisciWallet(B, 'solana', SOL_1);
    await inserisciWallet(B, 'solana', SOL_2);
    await expect(inserisciWallet(B, 'evm', EVM_1.toLowerCase())).rejects.toThrow(/limite_wallet/);
    await expect(inserisciLimite(B, 'settimana')).rejects.toThrow(/limite_solo_pro/);
  });

  it('con il Pro forzato spento l\'account di test torna Free', async () => {
    await segna(A, 1);
    await db.prepare('update account_test set pro_forzato = 0 where utente = ?1').bind(A).run();
    await inserisciLimite(A);
    await expect(inserisciLimite(A)).rejects.toThrow(/numero_limiti/);
  });

  it('tutti i trigger che leggono piano_utenti esistono ancora e la vista nomina account_test', async () => {
    const { results } = await db
      .prepare(`select name from sqlite_master where type = 'trigger' and sql like '%piano_utenti%' order by name`)
      .all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(['limiti_controlla_inserimento', 'limiti_controlla_modifica', 'wallet_utente_limite']);
    const vista = await db.prepare(`select sql from sqlite_master where type = 'view' and name = 'piano_utenti'`).first<string>('sql');
    expect(vista).toContain('account_test');
    expect(await conta(db, 'sqlite_master', `type = 'view' and sql like '%piano_utenti%' and name <> 'piano_utenti'`)).toBe(0);
  });
});

describe('cancellazione dell\'utente', () => {
  it('elimina a cascata sessioni, account e tutti i dati dell\'utente, non quelli degli altri', async () => {
    const C = 'utente-c';
    await creaUtente(db, C);
    await attivaPro(db, true);
    await rendiPro(db, C);
    const carta = await inserisciCarta(db, { tokenId: '1' });
    const ora = ADESSO();
    await db.batch([
      db.prepare(`insert into "session" (id, "expiresAt", token, "userId") values ('s', ?1, 'tok', ?2)`).bind(ora, C),
      db.prepare(`insert into "account" (id, "accountId", "providerId", "userId") values ('a', 'g', 'google', ?1)`).bind(C),
      db.prepare('insert into wallet_utente (utente, famiglia, indirizzo) values (?1, ?2, ?3)').bind(C, 'solana', SOL_1),
      db.prepare('insert into wallet_utente (utente, famiglia, indirizzo) values (?1, ?2, ?3)').bind(A, 'solana', SOL_1),
      db.prepare('insert into limiti (utente, importo_eur) values (?1, 10)').bind(C),
      db.prepare('insert into preferenze (utente) values (?1)').bind(C),
      db.prepare(`insert into iscrizioni_push (utente, endpoint, p256dh, auth) values (?1, 'https://push.esempio/c', 'k', 'a')`).bind(C),
      db.prepare(`insert into nonce_firma (utente, famiglia, indirizzo, messaggio, scade) values (?1, 'solana', ?2, 'm', ?3)`).bind(C, SOL_1, ora),
      db.prepare('insert into carte_seguite (utente, carta_id) values (?1, ?2)').bind(C, carta),
      db.prepare(`insert into pack_seguiti (utente, piattaforma, pack_slug) values (?1, 'courtyard', 'p')`).bind(C),
      db.prepare('insert into carte_ritiro (utente, carta_id, valore_eur) values (?1, ?2, 10)').bind(C, carta),
      db.prepare('insert into account_test (utente, pro_forzato) values (?1, 1)').bind(C),
    ]);
    await db.prepare('delete from "user" where id = ?1').bind(C).run();
    for (const tabella of [
      'wallet_utente', 'limiti', 'abbonamenti', 'preferenze', 'iscrizioni_push', 'nonce_firma', 'carte_seguite', 'pack_seguiti', 'carte_ritiro',
      'account_test',
    ]) {
      expect(await conta(db, tabella, 'utente = ?1', C)).toBe(0);
    }
    expect(await conta(db, '"session"')).toBe(0);
    expect(await conta(db, '"account"')).toBe(0);
    expect(await conta(db, 'wallet_utente', 'utente = ?1', A)).toBe(1);
    expect(await conta(db, 'carte')).toBe(1);
  });
});

describe('carte e pack seguiti, carte salvate per il ritiro (0004)', () => {
  it('i trigger usano i massimi di REGOLE_PIANO.pro', async () => {
    const sql = (nome: string) => db.prepare(`select sql from sqlite_master where type = 'trigger' and name = ?1`).bind(nome).first<string>('sql');
    expect(await sql('carte_seguite_limite')).toContain(`>= ${REGOLE_PIANO.pro.maxCarteSeguite}`);
    expect(await sql('pack_seguiti_limite')).toContain(`>= ${REGOLE_PIANO.pro.maxPackSeguiti}`);
    expect(await sql('carte_ritiro_limite')).toContain(`>= ${REGOLE_PIANO.pro.maxCarteRitiro}`);
  });
  it('vincoli: soglia tra i limiti di SOGLIA_DIFFERENZA_PCT, valore in euro non negativo, etichetta corta', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    const segui = (soglia: number | null) =>
      db.prepare('insert into carte_seguite (utente, carta_id, soglia_differenza_pct) values (?1, ?2, ?3)').bind(A, carta, soglia).run();
    await expect(segui(SOGLIA_DIFFERENZA_PCT.minima - 1)).rejects.toThrow(/CHECK/);
    await expect(segui(SOGLIA_DIFFERENZA_PCT.massima + 1)).rejects.toThrow(/CHECK/);
    await expect(segui(SOGLIA_DIFFERENZA_PCT.massima)).resolves.toBeTruthy();
    await expect(db.prepare('insert into carte_ritiro (utente, valore_eur) values (?1, -1)').bind(A).run()).rejects.toThrow(/CHECK/);
    await expect(db.prepare(`insert into carte_ritiro (utente, etichetta, valore_eur) values (?1, '', 1)`).bind(A).run()).rejects.toThrow(/CHECK/);
  });
  it('la carta eliminata lascia la carta salvata senza collegamento', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await db.prepare('insert into carte_ritiro (utente, carta_id, etichetta, valore_eur) values (?1, ?2, ?3, 1)').bind(A, carta, 'x').run();
    await db.prepare('delete from carte where id = ?1').bind(carta).run();
    expect(await db.prepare('select carta_id from carte_ritiro').first('carta_id')).toBeNull();
  });
});
