import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { attivaPro, come, creaDatabase, creaUtente } from './db.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SOL_1 = 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3';
const SOL_2 = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const EVM_1 = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';

let db: PGlite;

beforeAll(async () => {
  db = await creaDatabase();
  await creaUtente(db, A);
  await creaUtente(db, B);
});
afterAll(async () => db.close());

beforeEach(async () => {
  await db.exec(`
    delete from public.wallet_utente; delete from public.limiti; delete from public.abbonamenti;
    delete from public.movimenti; delete from public.stato_indicizzatore; delete from public.preferenze;
  `);
  await attivaPro(db, false);
});

const aggiungiWallet = (utente: string, famiglia: string, indirizzo: string, stato = 'sola_lettura') =>
  come(db, 'authenticated', utente, () =>
    db.query('insert into public.wallet_utente (famiglia, indirizzo, stato) values ($1, $2, $3) returning indirizzo', [famiglia, indirizzo, stato]),
  );

describe('migrazioni', () => {
  it('caricano il registro degli indirizzi, tutto da riverificare', async () => {
    const r = await db.query<{ n: number; verificati: number }>(
      'select count(*)::int as n, count(*) filter (where verificato)::int as verificati from public.indirizzi_piattaforma',
    );
    expect(r.rows[0]!.n).toBeGreaterThan(80);
    expect(r.rows[0]!.verificati).toBe(0);
  });
  it('salvano gli indirizzi EVM del registro in minuscolo', async () => {
    const r = await db.query<{ n: number }>(`select count(*)::int as n from public.indirizzi_piattaforma where chain <> 'solana' and indirizzo <> lower(indirizzo)`);
    expect(r.rows[0]!.n).toBe(0);
  });
});

describe('wallet degli utenti', () => {
  it('normalizza gli EVM e mette in coda Polygon e Base', async () => {
    const r = await aggiungiWallet(A, 'evm', EVM_1);
    expect((r.rows[0] as { indirizzo: string }).indirizzo).toBe(EVM_1.toLowerCase());
    const coda = await db.query<{ chain: string }>('select chain from public.stato_indicizzatore order by chain::text');
    expect(coda.rows.map((x) => x.chain)).toEqual(['base', 'polygon']);
  });
  it('rifiuta formati non validi', async () => {
    await expect(aggiungiWallet(A, 'solana', 'non-un-indirizzo')).rejects.toThrow();
    await expect(aggiungiWallet(A, 'evm', '0x123')).rejects.toThrow();
  });
  it('un utente non può aggiungere da solo un wallet "verificato"', async () => {
    await expect(aggiungiWallet(A, 'solana', SOL_1, 'verificato')).rejects.toThrow(/row-level security/);
  });
  it('Free: al massimo 2 wallet; Pro: oltre', async () => {
    await aggiungiWallet(A, 'solana', SOL_1);
    await aggiungiWallet(A, 'solana', SOL_2);
    await expect(aggiungiWallet(A, 'evm', EVM_1)).rejects.toThrow(/limite_wallet/);
    await attivaPro(db, true);
    await db.query(`insert into public.abbonamenti (utente, stato) values ($1, 'active')`, [A]);
    await expect(aggiungiWallet(A, 'evm', EVM_1)).resolves.toBeTruthy();
  });
  it('ogni utente vede solo i propri wallet', async () => {
    await aggiungiWallet(A, 'solana', SOL_1);
    await aggiungiWallet(B, 'solana', SOL_2);
    const visti = await come(db, 'authenticated', A, () => db.query<{ indirizzo: string }>('select indirizzo from public.wallet_utente'));
    expect(visti.rows.map((r) => r.indirizzo)).toEqual([SOL_1]);
  });
  it('si può cambiare solo l\'etichetta', async () => {
    await aggiungiWallet(A, 'solana', SOL_1);
    await come(db, 'authenticated', A, () => db.query(`update public.wallet_utente set etichetta = 'Principale'`));
    await expect(come(db, 'authenticated', A, () => db.query(`update public.wallet_utente set stato = 'verificato'`))).rejects.toThrow(/permission denied/);
  });
});

describe('movimenti', () => {
  async function inserisciMovimento(wallet: string, data: string, tx = 'tx1') {
    await db.query(
      `insert into public.movimenti (chain, tx, indice_evento, data, wallet, piattaforma, tipo, importo_micro, token)
       values ('solana', $1, 0, $2, $3, 'collector_crypt', 'acquisto_pack', 1000000, 'USDC')`,
      [tx, data, wallet],
    );
  }

  it('la stessa transazione non si duplica', async () => {
    await inserisciMovimento(SOL_1, new Date().toISOString());
    await expect(inserisciMovimento(SOL_1, new Date().toISOString())).rejects.toThrow(/duplicate key/);
  });
  it('visibili solo per i wallet collegati; Free limitato agli ultimi 12 mesi', async () => {
    await aggiungiWallet(A, 'solana', SOL_1);
    await inserisciMovimento(SOL_1, new Date().toISOString(), 'recente');
    await inserisciMovimento(SOL_1, '2020-01-01T00:00:00Z', 'vecchio');
    await inserisciMovimento(SOL_2, new Date().toISOString(), 'altrui');
    const visti = await come(db, 'authenticated', A, () => db.query<{ tx: string }>('select tx from public.movimenti'));
    expect(visti.rows.map((r) => r.tx)).toEqual(['recente']);
    await attivaPro(db, true);
    await db.query(`insert into public.abbonamenti (utente, stato) values ($1, 'active')`, [A]);
    const pro = await come(db, 'authenticated', A, () => db.query<{ tx: string }>('select tx from public.movimenti order by tx'));
    expect(pro.rows.map((r) => r.tx)).toEqual(['recente', 'vecchio']);
  });
  it('gli anonimi non leggono movimenti né wallet, ma leggono i dati pubblici', async () => {
    await expect(come(db, 'anon', null, () => db.query('select * from public.movimenti'))).rejects.toThrow(/permission denied/);
    await expect(come(db, 'anon', null, () => db.query('select * from public.wallet_utente'))).rejects.toThrow(/permission denied/);
    const reg = await come(db, 'anon', null, () => db.query('select 1 from public.indirizzi_piattaforma limit 1'));
    expect(reg.rows).toHaveLength(1);
  });
  it('le tabelle interne restano chiuse agli utenti', async () => {
    for (const t of ['stato_indicizzatore', 'nonce_firma', 'controlli_totali', 'limiti_richieste']) {
      await expect(come(db, 'authenticated', A, () => db.query(`select * from public.${t}`))).rejects.toThrow(/permission denied/);
    }
  });
});

describe('limiti di spesa', () => {
  const crea = (utente: string, periodo = 'mese', piattaforma: string | null = null) =>
    come(db, 'authenticated', utente, () =>
      db.query('insert into public.limiti (periodo, piattaforma, importo_eur) values ($1, $2, 100) returning id', [periodo, piattaforma]),
    );

  it('Free: un limite mensile complessivo', async () => {
    await crea(A);
    await expect(crea(A)).rejects.toThrow(/numero_limiti/);
  });
  it('Free: niente limiti settimanali o per piattaforma', async () => {
    await expect(crea(A, 'settimana')).rejects.toThrow(/limite_solo_pro/);
    await expect(crea(A, 'mese', 'courtyard')).rejects.toThrow(/limite_solo_pro/);
  });
  it('l\'utente non può modificare la data dell\'ultimo avviso', async () => {
    await crea(A);
    await expect(come(db, 'authenticated', A, () => db.query('update public.limiti set ultimo_avviso = now()'))).rejects.toThrow(/permission denied/);
  });
  it('cambiare l\'importo azzera l\'ultimo avviso', async () => {
    await crea(A);
    await db.query('update public.limiti set ultimo_avviso = now()');
    await come(db, 'authenticated', A, () => db.query('update public.limiti set importo_eur = 200'));
    const r = await db.query<{ ultimo_avviso: string | null }>('select ultimo_avviso from public.limiti');
    expect(r.rows[0]!.ultimo_avviso).toBeNull();
  });
});

describe('prova gratuita ed esportazione', () => {
  it('la prova non parte finché il Pro non è attivo, poi una sola volta', async () => {
    await expect(come(db, 'authenticated', A, () => db.query('select public.avvia_prova()'))).rejects.toThrow(/pro_non_attivo/);
    await attivaPro(db, true);
    await come(db, 'authenticated', A, () => db.query('select public.avvia_prova()'));
    const piano = await come(db, 'authenticated', A, () => db.query<{ p: string }>('select public.piano_utente() as p'));
    expect(piano.rows[0]!.p).toBe('pro');
    await expect(come(db, 'authenticated', A, () => db.query('select public.avvia_prova()'))).rejects.toThrow(/prova_gia_usata/);
  });
  it('esporta solo i dati dell\'utente', async () => {
    await aggiungiWallet(A, 'solana', SOL_1);
    await aggiungiWallet(B, 'solana', SOL_2);
    const r = await come(db, 'authenticated', A, () => db.query<{ d: { wallet: { indirizzo: string }[] } }>('select public.esporta_dati() as d'));
    expect(r.rows[0]!.d.wallet.map((w) => w.indirizzo)).toEqual([SOL_1]);
  });
  it('la cancellazione dell\'utente elimina i suoi dati', async () => {
    const C = '00000000-0000-4000-8000-00000000000c';
    await creaUtente(db, C);
    await aggiungiWallet(C, 'solana', SOL_1);
    await db.query('delete from auth.users where id = $1', [C]);
    const r = await db.query<{ n: number }>('select count(*)::int as n from public.wallet_utente where utente = $1', [C]);
    expect(r.rows[0]!.n).toBe(0);
  });
});

describe('limitazione delle richieste anonime', () => {
  it('consente fino al massimo per finestra', async () => {
    const esiti: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await db.query<{ ok: boolean }>(`select public.consuma_richiesta('hash-prova', 3, 3600) as ok`);
      esiti.push(r.rows[0]!.ok);
    }
    expect(esiti).toEqual([true, true, true, false]);
  });
});

describe('proprietario delle carte', () => {
  it('segue il passaggio più recente e salva gli EVM in minuscolo', async () => {
    const carta = await db.query<{ id: number }>(
      `insert into public.carte (piattaforma, chain, contratto, token_id) values ('courtyard', 'polygon', '0xc', '1') returning id`,
    );
    const id = carta.rows[0]!.id;
    const passaggio = (tx: string, data: string, a: string) =>
      db.query(
        `insert into public.passaggi_carta (carta_id, chain, tx, indice_evento, data, a, tipo) values ($1, 'polygon', $2, 0, $3, $4, 'trasferimento_in')`,
        [id, tx, data, a],
      );
    await passaggio('t2', '2026-12-02T00:00:00Z', '0xBBBB000000000000000000000000000000000000');
    await passaggio('t1', '2026-12-01T00:00:00Z', '0xAAAA000000000000000000000000000000000000');
    const r = await db.query<{ proprietario: string }>('select proprietario from public.carte where id = $1', [id]);
    expect(r.rows[0]!.proprietario).toBe('0xbbbb000000000000000000000000000000000000');
  });
});

describe('funzioni esposte', () => {
  it('gli utenti non chiamano le funzioni interne', async () => {
    for (const sql of [`select public.piano_di('${B}')`, `select public.consuma_richiesta('x', 1, 60)`]) {
      await expect(come(db, 'authenticated', A, () => db.query(sql))).rejects.toThrow(/permission denied/);
    }
  });
});
