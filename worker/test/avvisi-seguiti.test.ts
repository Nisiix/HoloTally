/**
 * Avvisi di carte e pack seguiti: rilevamento dalle righe in D1, un messaggio per utente, idempotenza
 * (mai due volte lo stesso evento), consenso, piano, errori d'invio e limiti dei lotti del piano gratuito.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Email, MittenteEmail } from '../../supabase/functions/_shared/email.ts';
import { creaLog } from '../../supabase/functions/_shared/log.ts';
import type { EsitoPush, InvioPush, NotificaPush } from '../../supabase/functions/_shared/push.ts';
import { CRON_SEGUITI } from '../src/app.ts';
import { carteConSoglia, salvaPreferenze, seguiCarta, seguiPack } from '../src/dati/index.ts';
import { eseguiAvvisiSeguiti, ordineUtenti, type DipendenzeSeguiti } from '../src/servizi/avvisi-seguiti.ts';
import { rigaEvento, testiAvvisoSeguiti } from '../src/servizi/testi-seguiti.ts';
import { attivaPro, creaUtente, rendiPro } from './d1.ts';
import { A, B, databaseConUtenti, EVM_1, inserisciCarta, inserisciPassaggio, inserisciRegola } from './aiuti.ts';
import { creaBanco } from './api.ts';

const ORA = new Date('2026-12-14T10:07:00.000Z');
const PAROLE_VIETATE = /occasion|conviene|affare|compra|acquista|vinci|bargain|deal|buy now|\bwin\b/i;

let db: D1Database;
let inviate: Email[];
let push: NotificaPush[];
let log: string[];
let emailRiesce: boolean;

const mittente: MittenteEmail = {
  async invia(e) {
    if (!emailRiesce) throw new Error('Resend ha risposto 500');
    inviate.push(e);
  },
};
const invioPush: InvioPush = {
  async invia(_i, contenuto): Promise<EsitoPush> {
    push.push(JSON.parse(contenuto) as NotificaPush);
    return 'inviata';
  },
};

function dipendenze(altro: Partial<DipendenzeSeguiti> = {}): DipendenzeSeguiti {
  return {
    db, email: mittente, push: invioPush, appUrl: 'https://holotally.esempio.dev', log: creaLog('prova', (r) => log.push(r)), ora: () => ORA, ...altro,
  };
}

const giro = (altro: Partial<DipendenzeSeguiti> = {}) => eseguiAvvisiSeguiti(dipendenze(altro));

beforeEach(async () => {
  ({ db } = await databaseConUtenti());
  inviate = [];
  push = [];
  log = [];
  emailRiesce = true;
  await attivaPro(db, true);
  await rendiPro(db, A);
  await salvaPreferenze(db, A, { lingua: 'it', consensoEmail: true, consensoPush: false });
});

describe('carte seguite: cambio di proprietario e vendita', () => {
  it('avvisa una volta sola per ogni nuovo passaggio', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1', nome: 'Charizard' });
    await inserisciPassaggio(db, { cartaId: carta, tx: 'prima', data: '2026-12-01T00:00:00.000Z' });
    await seguiCarta(db, A, carta, null);
    expect(await giro()).toMatchObject({ eventi: 0, avvisati: 0 });

    await inserisciPassaggio(db, { cartaId: carta, tx: 'vendita', tipo: 'acquisto_mercato', prezzoMicro: 120_000_000, data: '2026-12-13T09:00:00.000Z', a: EVM_1 });
    expect(await giro()).toMatchObject({ eventi: 1, avvisati: 1 });
    expect(inviate).toHaveLength(1);
    expect(inviate[0]!.a).toBe('utente-a@esempio.it');
    expect(inviate[0]!.testo).toContain('Charizard: venduta su Courtyard per 120,00 USDC il 13 dic 2026.');
    expect(inviate[0]!.testo).not.toContain(EVM_1.toLowerCase());
    expect(inviate[0]!.idempotenza).toMatch(/^seguiti-[0-9a-f]{40}$/);

    expect(await giro()).toMatchObject({ eventi: 0, avvisati: 0 });
    expect(inviate).toHaveLength(1);

    await inserisciPassaggio(db, { cartaId: carta, tx: 'trasferimento', data: '2026-12-14T08:00:00.000Z' });
    await inserisciPassaggio(db, { cartaId: carta, tx: 'ritiro', tipo: 'ritiro', data: '2026-12-14T09:00:00.000Z' });
    await giro();
    expect(inviate).toHaveLength(2);
    expect(inviate[1]!.testo).toContain('Charizard: ritirata come carta fisica il 14 dic 2026. Altri passaggi registrati: 1.');
    expect(log.join('\n')).not.toContain('@esempio.it');
  });

  it('due giri simultanei non inviano due volte (segnatura prima dell\'invio)', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await seguiCarta(db, A, carta, null);
    await inserisciPassaggio(db, { cartaId: carta, tx: 't1' });
    await Promise.all([giro(), giro()]);
    expect(inviate).toHaveLength(1);
  });
});

describe('pack seguiti: nuove versioni delle regole', () => {
  it('avvisa sui cambi di prezzo e buyback con vecchio → nuovo, in modo neutro', async () => {
    await inserisciRegola(db, { packSlug: 'base', hash: 'h1', lettoIl: '2026-12-01T04:00:00.000Z', nome: 'Pack base', prezzoMicro: 25_000_000, quotaBuyback: 0.85, finestraBuyback: '7 giorni' });
    await seguiPack(db, A, 'courtyard', 'base');
    await inserisciRegola(db, { packSlug: 'base', hash: 'h2', lettoIl: '2026-12-14T04:00:00.000Z', nome: 'Pack base', prezzoMicro: 30_000_000, quotaBuyback: 0.8, finestraBuyback: '7 giorni', distribuzione: { fasce: [] } });
    expect(await giro()).toMatchObject({ eventi: 1, avvisati: 1 });
    expect(inviate[0]!.testo).toContain(
      'Pack base (Courtyard): nuova versione delle regole letta il 14 dic 2026. Prezzo: 25,00 USDC → 30,00 USDC; Percentuale di buyback: 85% → 80%; Distribuzione dei valori: modificata.',
    );
    expect(inviate[0]!.testo).not.toMatch(PAROLE_VIETATE);
    await giro();
    expect(inviate).toHaveLength(1);
  });

  it('versione nuova senza cambi rilevanti o prima versione: segnata come vista, nessun avviso', async () => {
    await inserisciRegola(db, { packSlug: 'base', hash: 'h1', lettoIl: '2026-12-01T04:00:00.000Z', prezzoMicro: 25_000_000 });
    await seguiPack(db, A, 'courtyard', 'base');
    const solo = await inserisciRegola(db, { packSlug: 'base', hash: 'h2', lettoIl: '2026-12-14T04:00:00.000Z', prezzoMicro: 25_000_000 });
    await db.prepare(`insert into sorgenti_regole (url, piattaforma, pack_slug) values ('https://esempio/n', 'beezie', 'nuovo')`).run();
    await seguiPack(db, A, 'beezie', 'nuovo');
    const prima = await inserisciRegola(db, { piattaforma: 'beezie', packSlug: 'nuovo', hash: 'n1', lettoIl: '2026-12-14T04:00:00.000Z', prezzoMicro: 5 });
    expect(await giro()).toMatchObject({ eventi: 2, avvisati: 0 });
    expect(inviate).toHaveLength(0);
    const { results } = await db.prepare('select ultima_versione_vista as v from pack_seguiti order by pack_slug').all<{ v: number }>();
    expect(results.map((r) => r.v)).toEqual([solo, prima]);
  });

  it('una versione vecchia che torna attuale è un cambio rispetto a quella vista', async () => {
    await inserisciRegola(db, { packSlug: 'base', hash: 'h1', lettoIl: '2026-12-01T04:00:00.000Z', prezzoMicro: 25_000_000 });
    await inserisciRegola(db, { packSlug: 'base', hash: 'h2', lettoIl: '2026-12-02T04:00:00.000Z', prezzoMicro: 30_000_000 });
    await seguiPack(db, A, 'courtyard', 'base');
    // Il lettore ritrova la pagina con l'hash h1: la riga vecchia diventa la più recente.
    await db.prepare(`update regole_pack set letto_il = '2026-12-14T04:00:00.000Z' where hash = 'h1'`).run();
    await giro();
    expect(inviate[0]!.testo).toContain('Prezzo: 30,00 USDC → 25,00 USDC');
  });
});

describe('differenza di prezzo tra piattaforme', () => {
  async function cartaSuDuePiattaforme(valoreAltra: number) {
    const carta = await inserisciCarta(db, { tokenId: '1', nome: 'Mew', certificato: '777', valoreDichiaratoMicro: 100_000_000 });
    const altra = await inserisciCarta(db, {
      tokenId: '2', chain: 'solana', contratto: 'mint', piattaforma: 'collector_crypt', certificato: '777', valoreDichiaratoMicro: valoreAltra,
    });
    return { carta, altra };
  }

  it('avvisa quando supera la soglia, non ripete finché resta sopra, si riarma quando torna sotto', async () => {
    const { carta, altra } = await cartaSuDuePiattaforme(130_000_000);
    await seguiCarta(db, A, carta, 25);
    expect(await giro()).toMatchObject({ eventi: 1, avvisati: 1 });
    expect(inviate[0]!.testo).toContain(
      'Mew: differenza di prezzo tra piattaforme del 30% (la tua soglia è 25%). Collector Crypt 130,00 USDC (valore dichiarato), Courtyard 100,00 USDC (valore dichiarato).',
    );
    expect(inviate[0]!.testo).not.toMatch(PAROLE_VIETATE);
    await giro();
    expect(inviate).toHaveLength(1);

    await db.prepare('update carte set valore_dichiarato_micro = 110000000 where id = ?1').bind(altra).run();
    expect(await giro()).toMatchObject({ eventi: 1, avvisati: 0 });
    expect(await db.prepare('select differenza_avvisata from carte_seguite').first('differenza_avvisata')).toBe(0);

    await db.prepare('update carte set valore_dichiarato_micro = 140000000 where id = ?1').bind(altra).run();
    await giro();
    expect(inviate).toHaveLength(2);
  });

  it('avviso spento (soglia null): nessuna valutazione', async () => {
    const { carta } = await cartaSuDuePiattaforme(300_000_000);
    await seguiCarta(db, A, carta, null);
    expect(await giro()).toMatchObject({ eventi: 0 });
  });

  it('a rotazione: LOTTO_DIFFERENZE carte per giro, tutte valutate in più giri', async () => {
    for (let i = 0; i < 7; i++) {
      const c = await inserisciCarta(db, { tokenId: `r${i}`, certificato: `9${i}` });
      await seguiCarta(db, A, c);
    }
    const visti = new Set<number>();
    for (let t = 0; t < 3; t++) for (const c of await carteConSoglia(db, 3, t * 3)) visti.add(c.cartaId);
    expect(visti.size).toBe(7);
    expect(await carteConSoglia(db, 3, 0)).toHaveLength(3);
  });
});

describe('un messaggio per utente, consenso e piano', () => {
  it('eventi di tipi diversi dello stesso utente arrivano in un solo messaggio, anche via push', async () => {
    await salvaPreferenze(db, A, { lingua: 'en', consensoEmail: true, consensoPush: true });
    await db.prepare(`insert into iscrizioni_push (utente, endpoint, p256dh, auth) values (?1, 'https://push.esempio/a', 'k', 'a')`).bind(A).run();
    const carta = await inserisciCarta(db, { tokenId: '1', nome: 'Lugia' });
    await seguiCarta(db, A, carta, null);
    await inserisciRegola(db, { packSlug: 'base', hash: 'h1', lettoIl: '2026-12-01T04:00:00.000Z', nome: 'Base', prezzoMicro: 1_000_000 });
    await seguiPack(db, A, 'courtyard', 'base');
    await inserisciPassaggio(db, { cartaId: carta, tx: 't', tipo: 'buyback', prezzoMicro: 40_000_000, data: '2026-12-13T00:00:00.000Z' });
    await inserisciRegola(db, { packSlug: 'base', hash: 'h2', lettoIl: '2026-12-14T04:00:00.000Z', nome: 'Base', prezzoMicro: 2_000_000 });
    expect(await giro()).toMatchObject({ eventi: 2, avvisati: 1 });
    expect(inviate).toHaveLength(1);
    expect(inviate[0]!.oggetto).toBe('Updates on the cards and packs you follow');
    expect(inviate[0]!.testo).toContain('Lugia: sold back to the platform Courtyard for 40.00 USDC on 13 Dec 2026.');
    expect(inviate[0]!.testo).toContain('Price: 1.00 USDC → 2.00 USDC');
    expect(push).toEqual([{ titolo: 'Followed cards and packs', testo: expect.stringContaining('More updates: 1.'), url: 'https://holotally.esempio.dev/app/seguiti', tag: 'seguiti' }]);
  });

  it('senza consenso: nessun invio, evento consumato (nessun avviso vecchio dopo il consenso)', async () => {
    await salvaPreferenze(db, A, { lingua: 'it', consensoEmail: false, consensoPush: false });
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await seguiCarta(db, A, carta, null);
    await inserisciPassaggio(db, { cartaId: carta, tx: 't' });
    expect(await giro()).toMatchObject({ eventi: 1, senzaConsenso: 1, avvisati: 0 });
    await salvaPreferenze(db, A, { lingua: 'it', consensoEmail: true, consensoPush: false });
    await giro();
    expect(inviate).toHaveLength(0);
  });

  it('canale push senza iscrizioni e email spenta: come senza consenso', async () => {
    await salvaPreferenze(db, A, { lingua: 'it', consensoEmail: false, consensoPush: true });
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await seguiCarta(db, A, carta, null);
    await inserisciPassaggio(db, { cartaId: carta, tx: 't' });
    expect(await giro()).toMatchObject({ senzaConsenso: 1 });
    expect(push).toHaveLength(0);
  });

  it('utente tornato al Free: eventi consumati senza invio', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await seguiCarta(db, A, carta, null);
    await db.prepare(`update abbonamenti set stato = 'canceled' where utente = ?1`).bind(A).run();
    await inserisciPassaggio(db, { cartaId: carta, tx: 't' });
    expect(await giro()).toMatchObject({ eventi: 1, nonPro: 1, avvisati: 0 });
    await rendiPro(db, A);
    await giro();
    expect(inviate).toHaveLength(0);
  });

  it('se nessun canale riesce la segnatura si annulla e l\'avviso riparte al giro dopo', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await seguiCarta(db, A, carta, null);
    await inserisciPassaggio(db, { cartaId: carta, tx: 't' });
    emailRiesce = false;
    expect(await giro()).toMatchObject({ errori: 1, avvisati: 0 });
    expect(await db.prepare('select ultimo_passaggio_visto from carte_seguite').first('ultimo_passaggio_visto')).toBe(0);
    emailRiesce = true;
    expect(await giro()).toMatchObject({ avvisati: 1 });
    expect(inviate).toHaveLength(1);
  });
});

describe('limiti del piano gratuito (CPU e richieste esterne)', () => {
  async function utentiConEvento(n: number) {
    const utenti: string[] = [];
    for (let i = 0; i < n; i++) {
      const u = `utente-${i}`;
      await creaUtente(db, u);
      await rendiPro(db, u);
      await salvaPreferenze(db, u, { lingua: 'it', consensoEmail: true, consensoPush: false });
      const carta = await inserisciCarta(db, { tokenId: `u${i}` });
      await seguiCarta(db, u, carta, null);
      await inserisciPassaggio(db, { cartaId: carta, tx: `t${i}` });
      utenti.push(u);
    }
    return utenti;
  }

  it('oltre il budget di richieste esterne gli utenti restano per il giro dopo, senza perdere eventi', async () => {
    await utentiConEvento(3);
    expect(await giro({ budgetRichieste: 2 })).toMatchObject({ avvisati: 2, rinviati: 1 });
    expect(await giro({ budgetRichieste: 2 })).toMatchObject({ avvisati: 1, rinviati: 0 });
    expect(new Set(inviate.map((e) => e.a)).size).toBe(3);
  });

  it('al massimo lottoEventi righe di eventi lette per giro', async () => {
    await utentiConEvento(3);
    expect(await giro({ lottoEventi: 2 })).toMatchObject({ eventi: 2, avvisati: 2 });
    expect(await giro({ lottoEventi: 2 })).toMatchObject({ eventi: 1, avvisati: 1 });
  });

  it('l\'ordine degli utenti ruota a ogni quarto d\'ora', () => {
    const utenti = ['a', 'b', 'c'];
    const primi = new Set([0, 1, 2].map((t) => ordineUtenti(utenti, new Date(ORA.getTime() + t * 15 * 60_000))[0]));
    expect(primi.size).toBe(3);
    expect(ordineUtenti([], ORA)).toEqual([]);
  });
});

describe('testi', () => {
  it('righe neutre per ogni tipo di evento, senza inviti all\'acquisto', () => {
    const righe = [
      rigaEvento({ tipo: 'carta', cartaId: 5, nome: null, evento: 'cambio_proprietario', piattaforma: null, prezzoMicro: null, data: '2026-12-01T00:00:00Z', altri: 0 }, 'it'),
      rigaEvento({ tipo: 'pack', piattaforma: 'phygitals', nome: 'P', data: '2026-12-01T00:00:00Z', cambi: [{ campo: 'finestra_buyback', prima: null, dopo: '3 giorni' }] }, 'it'),
    ];
    expect(righe).toEqual([
      'Carta n. 5: ha cambiato proprietario il 1 dic 2026.',
      'P (Phygitals): nuova versione delle regole letta il 1 dic 2026. Finestra di buyback: non indicato → 3 giorni.',
    ]);
    const t = testiAvvisoSeguiti({ lingua: 'it', eventi: [], url: null });
    for (const testo of [t.testo, t.html, ...righe]) expect(testo).not.toMatch(PAROLE_VIETATE);
    expect(t.testo).toContain('800 558 822');
  });
});

describe('Cron Trigger', () => {
  it('CRON_SEGUITI esegue il giro con Resend, senza email nei log', async () => {
    const banco = creaBanco();
    banco.ora.valore = ORA;
    const { id, cookie } = await banco.accedi('seguace@esempio.it');
    await attivaPro(banco.db, true);
    await rendiPro(banco.db, id);
    await banco.richiesta('PUT', '/api/dati/preferenze', { cookie, corpo: { lingua: 'it', consensoEmail: true, consensoPush: false } });
    const carta = await inserisciCarta(banco.db, { tokenId: '1' });
    expect((await banco.richiesta('POST', '/api/dati/carte-seguite', { cookie, corpo: { cartaId: carta } })).status).toBe(201);
    await inserisciPassaggio(banco.db, { cartaId: carta, tx: 't' });
    const prima = banco.chiamate.length;
    await banco.worker.scheduled({ cron: CRON_SEGUITI }, banco.env);
    const email = banco.chiamate.slice(prima).filter((c) => c.url === 'https://api.resend.com/emails');
    expect(email).toHaveLength(1);
    expect(email[0]!.intestazioni.get('Idempotency-Key')).toMatch(/^seguiti-/);
    expect(banco.log.join('\n')).toContain('avvisi_seguiti_completati');
    expect(banco.log.join('\n')).not.toContain('seguace@esempio.it');
    await banco.worker.scheduled({ cron: CRON_SEGUITI }, banco.env);
    expect(banco.chiamate.slice(prima).filter((c) => c.url === 'https://api.resend.com/emails')).toHaveLength(1);
  });

  it('nessun evento: nessuna richiesta esterna', async () => {
    await rendiPro(db, B);
    expect(await giro()).toEqual({ eventi: 0, avvisati: 0, senzaConsenso: 0, nonPro: 0, rinviati: 0, errori: 0 });
  });
});
