/** Rotte /api/dati: risposte, validazione, errori del database e isolamento tra utenti via HTTP. */
import { beforeEach, describe, expect, it } from 'vitest';
import { attivaPro, rendiPro } from './d1.ts';
import { EVM_1, inserisciCarta, inserisciMovimento, SOL_1, SOL_2 } from './aiuti.ts';
import { corpo, creaBanco, type Banco } from './api.ts';

let b: Banco;
let a: { cookie: string; id: string };
let altro: { cookie: string; id: string };

beforeEach(async () => {
  b = creaBanco();
  a = await b.accedi('a@esempio.it');
  altro = await b.accedi('b@esempio.it');
});

const LIMITE = { periodo: 'mese', piattaforma: null, importoEur: 50, canale: 'email', attivo: true };

describe('dati pubblici', () => {
  it('pro-attivo, cambi, tariffe e regole senza sessione', async () => {
    expect(await corpo(await b.richiesta('GET', '/api/dati/pro-attivo'))).toEqual({ proAttivo: false });
    await b.db.prepare(`insert into cambi_eur (giorno, eur_per_usd) values ('2026-12-01', 0.9), ('2026-12-05', 0.91)`).run();
    const cambi = await corpo<{ giorno: string }[]>(await b.richiesta('GET', '/api/dati/cambi?dal=2026-12-03'));
    expect(cambi.map((c) => c.giorno)).toEqual(['2026-12-01', '2026-12-05']);
    expect((await b.richiesta('GET', '/api/dati/tariffe-ritiro')).status).toBe(200);
    expect((await b.richiesta('GET', '/api/dati/regole?limite=10&offset=0')).status).toBe(200);
    expect(await corpo(await b.richiesta('GET', '/api/dati/regole/courtyard/pack-base'))).toBeNull();
  });

  it('carta, passaggi e carte con certificato', async () => {
    const id = await inserisciCarta(b.db, { tokenId: '1', nome: 'Charizard', certificato: '12345678' });
    const carta = await corpo<{ id: number; metadati: unknown }>(await b.richiesta('GET', `/api/dati/carte/${id}`));
    expect(carta).toMatchObject({ id, nome: 'Charizard', metadati: {} });
    expect(await corpo(await b.richiesta('GET', `/api/dati/carte/${id}/passaggi`))).toEqual([]);
    expect(await corpo(await b.richiesta('GET', '/api/dati/carte/999999'))).toBeNull();
    const conCertificato = await corpo<{ id: number }[]>(await b.richiesta('GET', '/api/dati/certificati/12345678/carte'));
    expect(conCertificato.map((c) => c.id)).toEqual([id]);
  });

  it('parametri non validi: 400 input_non_valido', async () => {
    for (const percorso of [
      '/api/dati/cambi?dal=ieri',
      '/api/dati/carte/abc',
      '/api/dati/carte/0',
      '/api/dati/regole?limite=5000',
      '/api/dati/regole/sconosciuta/pack',
      '/api/dati/tariffe-ritiro?paese=italia',
      '/api/dati/certificati/12%2034/carte',
    ]) {
      const r = await b.richiesta('GET', percorso);
      expect(r.status, percorso).toBe(400);
      expect((await corpo<{ errore: { codice: string } }>(r)).errore.codice).toBe('input_non_valido');
    }
  });
});

describe('piano e abbonamento', () => {
  it('piano free, nessun abbonamento, prova non disponibile finché il Pro non è attivo', async () => {
    expect(await corpo(await b.richiesta('GET', '/api/dati/piano', { cookie: a.cookie }))).toEqual({ piano: 'free' });
    expect(await corpo(await b.richiesta('GET', '/api/dati/abbonamento', { cookie: a.cookie }))).toBeNull();
    const r = await b.richiesta('POST', '/api/dati/prova', { cookie: a.cookie });
    expect(r.status).toBe(403);
    expect(await corpo(r)).toEqual({ errore: { codice: 'pro_non_attivo' } });
  });

  it('prova avviata una sola volta: poi prova_gia_usata (409)', async () => {
    await attivaPro(b.db, true);
    const r = await b.richiesta('POST', '/api/dati/prova', { cookie: a.cookie });
    expect(r.status).toBe(200);
    expect((await corpo<{ provaFino: string }>(r)).provaFino).toMatch(/^\d{4}-/);
    expect(await corpo(await b.richiesta('GET', '/api/dati/piano', { cookie: a.cookie }))).toEqual({ piano: 'pro' });
    const ancora = await b.richiesta('POST', '/api/dati/prova', { cookie: a.cookie });
    expect(ancora.status).toBe(409);
    expect(await corpo(ancora)).toEqual({ errore: { codice: 'prova_gia_usata' } });
  });

  it('esportazione dei propri dati come allegato JSON', async () => {
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    const r = await b.richiesta('GET', '/api/dati/esportazione', { cookie: a.cookie });
    expect(r.headers.get('Content-Disposition')).toContain('attachment');
    const dati = await corpo<{ wallet: { indirizzo: string }[] }>(r);
    expect(dati.wallet.map((w) => w.indirizzo)).toEqual([SOL_1]);
  });
});

describe('wallet', () => {
  it('aggiunge (201), elenca, rinomina e rimuove', async () => {
    const r = await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { famiglia: 'evm', indirizzo: EVM_1, etichetta: 'Principale' } });
    expect(r.status).toBe(201);
    const w = await corpo<{ id: string; indirizzo: string; stato: string }>(r);
    expect(w).toMatchObject({ indirizzo: EVM_1.toLowerCase(), stato: 'sola_lettura', etichetta: 'Principale' });
    expect((await b.richiesta('PATCH', `/api/dati/wallet/${w.id}`, { cookie: a.cookie, corpo: { etichetta: 'Nuovo' } })).status).toBe(204);
    const elenco = await corpo<{ etichetta: string }[]>(await b.richiesta('GET', '/api/dati/wallet', { cookie: a.cookie }));
    expect(elenco.map((x) => x.etichetta)).toEqual(['Nuovo']);
    expect((await b.richiesta('DELETE', `/api/dati/wallet/${w.id}`, { cookie: a.cookie })).status).toBe(204);
    expect(await corpo(await b.richiesta('GET', '/api/dati/wallet', { cookie: a.cookie }))).toEqual([]);
  });

  it('duplicato (409 wallet_duplicato) e limite del piano (409 limite_wallet con il massimo)', async () => {
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    const doppio = await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    expect(doppio.status).toBe(409);
    expect(await corpo(doppio)).toEqual({ errore: { codice: 'wallet_duplicato' } });
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_2 } });
    const terzo = await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: EVM_1 } });
    expect(terzo.status).toBe(409);
    expect(await corpo(terzo)).toEqual({ errore: { codice: 'limite_wallet', massimo: 2 } });
  });

  it('input non validi: indirizzo, famiglia incoerente, etichetta lunga, id non uuid, corpo non JSON', async () => {
    const casi: [string, string, unknown][] = [
      ['POST', '/api/dati/wallet', { indirizzo: 'non-un-indirizzo' }],
      ['POST', '/api/dati/wallet', { famiglia: 'evm', indirizzo: SOL_1 }],
      ['POST', '/api/dati/wallet', { indirizzo: SOL_1, etichetta: 'x'.repeat(41) }],
      ['POST', '/api/dati/wallet', '{rotto'],
      ['PATCH', '/api/dati/wallet/123', { etichetta: 'x' }],
      ['DELETE', '/api/dati/wallet/123', undefined],
    ];
    for (const [metodo, percorso, dati] of casi) {
      const r = await b.richiesta(metodo, percorso, { cookie: a.cookie, ...(dati === undefined ? {} : { corpo: dati }) });
      expect(r.status, `${metodo} ${percorso} ${JSON.stringify(dati)}`).toBe(400);
    }
  });
});

describe('movimenti e carte dell\'utente', () => {
  it('solo i movimenti dei propri wallet, filtrabili per periodo', async () => {
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    await inserisciMovimento(b.db, { wallet: SOL_1, tx: 'vecchio', data: '2026-11-01T10:00:00.000Z' });
    await inserisciMovimento(b.db, { wallet: SOL_1, tx: 'nuovo', data: '2026-12-10T10:00:00.000Z' });
    await inserisciMovimento(b.db, { wallet: SOL_2, tx: 'di-altri' });
    const tutti = await corpo<{ tx: string; stimato: boolean }[]>(await b.richiesta('GET', '/api/dati/movimenti', { cookie: a.cookie }));
    expect(tutti.map((m) => m.tx)).toEqual(['vecchio', 'nuovo']);
    expect(tutti[0]!.stimato).toBe(false);
    const dal = await corpo<{ tx: string }[]>(await b.richiesta('GET', '/api/dati/movimenti?dal=2026-12-01T00:00:00Z', { cookie: a.cookie }));
    expect(dal.map((m) => m.tx)).toEqual(['nuovo']);
    expect((await b.richiesta('GET', '/api/dati/movimenti?al=domani', { cookie: a.cookie })).status).toBe(400);
  });

  it('carte possedute dai propri wallet', async () => {
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    await inserisciCarta(b.db, { chain: 'solana', tokenId: '0', contratto: 'mint1', proprietario: SOL_1, nome: 'Mia' });
    await inserisciCarta(b.db, { chain: 'solana', tokenId: '0', contratto: 'mint2', proprietario: SOL_2, nome: 'Altrui' });
    const carte = await corpo<{ nome: string }[]>(await b.richiesta('GET', '/api/dati/carte', { cookie: a.cookie }));
    expect(carte.map((c) => c.nome)).toEqual(['Mia']);
  });
});

describe('limiti di spesa', () => {
  it('crea, aggiorna, elenca ed elimina; nel Free un solo limite mensile', async () => {
    const r = await b.richiesta('POST', '/api/dati/limiti', { cookie: a.cookie, corpo: LIMITE });
    expect(r.status).toBe(201);
    const l = await corpo<{ id: string; attivo: boolean }>(r);
    expect(l.attivo).toBe(true);
    expect((await b.richiesta('PUT', `/api/dati/limiti/${l.id}`, { cookie: a.cookie, corpo: { ...LIMITE, importoEur: 80 } })).status).toBe(204);
    const elenco = await corpo<{ importo_eur: number }[]>(await b.richiesta('GET', '/api/dati/limiti', { cookie: a.cookie }));
    expect(elenco.map((x) => x.importo_eur)).toEqual([80]);
    const secondo = await b.richiesta('POST', '/api/dati/limiti', { cookie: a.cookie, corpo: LIMITE });
    expect(await corpo(secondo)).toEqual({ errore: { codice: 'numero_limiti' } });
    const settimanale = await b.richiesta('PUT', `/api/dati/limiti/${l.id}`, { cookie: a.cookie, corpo: { ...LIMITE, periodo: 'settimana' } });
    expect(settimanale.status).toBe(403);
    expect(await corpo(settimanale)).toEqual({ errore: { codice: 'limite_solo_pro' } });
    expect((await b.richiesta('DELETE', `/api/dati/limiti/${l.id}`, { cookie: a.cookie })).status).toBe(204);
  });

  it('validazione dei campi del limite', async () => {
    for (const sbagliato of [
      { ...LIMITE, periodo: 'anno' },
      { ...LIMITE, importoEur: -1 },
      { ...LIMITE, importoEur: '50' },
      { ...LIMITE, canale: 'sms' },
      { ...LIMITE, attivo: 'si' },
      { ...LIMITE, piattaforma: 'ebay' },
    ]) {
      expect((await b.richiesta('POST', '/api/dati/limiti', { cookie: a.cookie, corpo: sbagliato })).status).toBe(400);
    }
  });

  it('nel Pro più limiti e periodi diversi', async () => {
    await attivaPro(b.db, true);
    await rendiPro(b.db, a.id);
    expect((await b.richiesta('POST', '/api/dati/limiti', { cookie: a.cookie, corpo: { ...LIMITE, periodo: 'giorno', piattaforma: 'beezie' } })).status).toBe(201);
    expect((await b.richiesta('POST', '/api/dati/limiti', { cookie: a.cookie, corpo: LIMITE })).status).toBe(201);
  });
});

describe('preferenze e notifiche push', () => {
  const ISCRIZIONE = { endpoint: 'https://push.esempio/abc', p256dh: 'BPq0', auth: 'c2VncmV0bw' };

  it('preferenze: null finché non salvate, poi la riga salvata', async () => {
    expect(await corpo(await b.richiesta('GET', '/api/dati/preferenze', { cookie: a.cookie }))).toBeNull();
    const r = await b.richiesta('PUT', '/api/dati/preferenze', { cookie: a.cookie, corpo: { lingua: 'en', consensoEmail: true, consensoPush: false } });
    expect(await corpo(r)).toMatchObject({ lingua: 'en', consenso_email: true, consenso_push: false });
    expect((await b.richiesta('PUT', '/api/dati/preferenze', { cookie: a.cookie, corpo: { lingua: 'fr', consensoEmail: true, consensoPush: false } })).status).toBe(400);
  });

  it('iscrizione push: salva e rimuove; endpoint non https rifiutato', async () => {
    expect((await b.richiesta('PUT', '/api/dati/iscrizioni-push', { cookie: a.cookie, corpo: ISCRIZIONE })).status).toBe(204);
    expect((await b.richiesta('PUT', '/api/dati/iscrizioni-push', { cookie: a.cookie, corpo: { ...ISCRIZIONE, endpoint: 'http://x' } })).status).toBe(400);
    expect((await b.richiesta('DELETE', '/api/dati/iscrizioni-push', { cookie: a.cookie, corpo: { endpoint: ISCRIZIONE.endpoint } })).status).toBe(204);
    expect(await b.db.prepare('select count(*) as n from iscrizioni_push').first<number>('n')).toBe(0);
  });
});

describe('isolamento tra utenti via HTTP', () => {
  it("l'utente B non legge, non modifica e non elimina wallet, limiti, preferenze e iscrizioni di A", async () => {
    const w = await corpo<{ id: string }>(await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1, etichetta: 'di A' } }));
    const l = await corpo<{ id: string }>(await b.richiesta('POST', '/api/dati/limiti', { cookie: a.cookie, corpo: LIMITE }));
    await b.richiesta('PUT', '/api/dati/preferenze', { cookie: a.cookie, corpo: { lingua: 'en', consensoEmail: true, consensoPush: true } });
    await b.richiesta('PUT', '/api/dati/iscrizioni-push', { cookie: a.cookie, corpo: { endpoint: 'https://push.esempio/a', p256dh: 'k', auth: 'a' } });
    await inserisciMovimento(b.db, { wallet: SOL_1, tx: 'di-a' });

    expect(await corpo(await b.richiesta('GET', '/api/dati/wallet', { cookie: altro.cookie }))).toEqual([]);
    expect(await corpo(await b.richiesta('GET', '/api/dati/limiti', { cookie: altro.cookie }))).toEqual([]);
    expect(await corpo(await b.richiesta('GET', '/api/dati/movimenti', { cookie: altro.cookie }))).toEqual([]);
    expect(await corpo(await b.richiesta('GET', '/api/dati/preferenze', { cookie: altro.cookie }))).toBeNull();

    const rinomina = await b.richiesta('PATCH', `/api/dati/wallet/${w.id}`, { cookie: altro.cookie, corpo: { etichetta: 'rubato' } });
    expect(rinomina.status).toBe(404);
    expect(await corpo(rinomina)).toEqual({ errore: { codice: 'non_trovato' } });
    expect((await b.richiesta('PUT', `/api/dati/limiti/${l.id}`, { cookie: altro.cookie, corpo: { ...LIMITE, importoEur: 1 } })).status).toBe(404);
    await b.richiesta('DELETE', `/api/dati/wallet/${w.id}`, { cookie: altro.cookie });
    await b.richiesta('DELETE', `/api/dati/limiti/${l.id}`, { cookie: altro.cookie });
    await b.richiesta('DELETE', '/api/dati/iscrizioni-push', { cookie: altro.cookie, corpo: { endpoint: 'https://push.esempio/a' } });
    const sovrascrivi = await b.richiesta('PUT', '/api/dati/iscrizioni-push', { cookie: altro.cookie, corpo: { endpoint: 'https://push.esempio/a', p256dh: 'x', auth: 'y' } });
    expect(sovrascrivi.status).toBe(401);

    const walletA = await corpo<{ etichetta: string }[]>(await b.richiesta('GET', '/api/dati/wallet', { cookie: a.cookie }));
    expect(walletA.map((x) => x.etichetta)).toEqual(['di A']);
    const limitiA = await corpo<{ importo_eur: number }[]>(await b.richiesta('GET', '/api/dati/limiti', { cookie: a.cookie }));
    expect(limitiA.map((x) => x.importo_eur)).toEqual([50]);
    expect(await b.db.prepare('select p256dh from iscrizioni_push').first<string>('p256dh')).toBe('k');
    expect((await corpo<{ tx: string }[]>(await b.richiesta('GET', '/api/dati/movimenti', { cookie: a.cookie }))).map((m) => m.tx)).toEqual(['di-a']);
  });

  it("l'esportazione contiene solo i dati di chi la chiede", async () => {
    await b.richiesta('POST', '/api/dati/wallet', { cookie: a.cookie, corpo: { indirizzo: SOL_1 } });
    const dati = await corpo<{ wallet: unknown[] }>(await b.richiesta('GET', '/api/dati/esportazione', { cookie: altro.cookie }));
    expect(dati.wallet).toEqual([]);
  });
});
