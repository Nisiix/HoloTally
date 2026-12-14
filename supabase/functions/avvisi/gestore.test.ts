import { beforeEach, describe, expect, it } from 'vitest';
import type { Movimento } from '@holotally/core';
import { creaGestoreAvvisi, type LimiteAttivo, type Preferenze, type RepoAvvisi } from './gestore.ts';
import type { Email } from '../_shared/email.ts';
import type { IscrizionePush } from '../_shared/push.ts';
import { APP_URL, BASE, UTENTE_A, UTENTE_B, leggi, richiesta } from '../_shared/per-i-test.ts';

const ORA = new Date('2026-12-14T10:00:00Z');
const CHIAVE = 'service-role-segreta';
const WA = 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3';
const WB = '0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed';

const mov = (wallet: string, data: string, micro: number, piattaforma: Movimento['piattaforma'] = 'collector_crypt', tipo: Movimento['tipo'] = 'acquisto_pack'): Movimento => ({
  chain: 'solana', tx: `${wallet}-${data}-${micro}`, indiceEvento: 0, data, wallet, piattaforma, tipo, importoMicro: micro, token: 'USDC', stimato: false,
});
const limite = (o: Partial<LimiteAttivo> = {}): LimiteAttivo => ({
  id: 'l-a', utente: UTENTE_A, periodo: 'mese', piattaforma: null, importoEur: 100, canale: 'email', attivo: true, ultimoAvviso: null, ...o,
});

let limiti: LimiteAttivo[];
let movimenti: Movimento[];
let preferenze: Map<string, Preferenze>;
let iscrizioni: IscrizionePush[];
let email: Email[];
let push: { endpoint: string; contenuto: string }[];
let avvisati: [string, string][];
let eliminate: string[];
let chiestiDal: Date[];

const repo: RepoAvvisi = {
  limitiAttivi: async () => limiti,
  walletDegliUtenti: async (utenti) => [
    { utente: UTENTE_A, indirizzo: WA },
    { utente: UTENTE_B, indirizzo: WB },
    { utente: UTENTE_B, indirizzo: WA },
  ].filter((w) => utenti.includes(w.utente)),
  acquistiDal: async (indirizzi, dal) => { chiestiDal.push(dal); return movimenti.filter((m) => indirizzi.includes(m.wallet) && new Date(m.data) >= dal); },
  cambiDal: async () => new Map([['2026-11-01', 0.9]]),
  preferenze: async (utenti) => new Map([...preferenze].filter(([u]) => utenti.includes(u))),
  emailUtente: async (u) => (u === UTENTE_A ? 'a@esempio.it' : null),
  iscrizioniPush: async () => iscrizioni,
  eliminaIscrizione: async (id) => { eliminate.push(id); },
  segnaAvvisato: async (id, quando) => { avvisati.push([id, quando]); },
};

function prepara(o: { conEmail?: boolean; conPush?: boolean } = {}) {
  return creaGestoreAvvisi({
    ...BASE,
    chiaveServizio: CHIAVE,
    repo,
    email: o.conEmail === false ? null : { invia: async (e) => { email.push(e); } },
    push: o.conPush === false ? null : { invia: async (i, contenuto) => { push.push({ endpoint: i.endpoint, contenuto }); return i.id === 'scaduta' ? 'scaduta' : 'inviata'; } },
    appUrl: APP_URL,
    ora: () => ORA,
  });
}
const esegui = (g = prepara(), token = CHIAVE) => g(richiesta('POST', undefined, { token })).then(leggi);

beforeEach(() => {
  limiti = [limite()];
  // 120 USDC a dicembre × 0,9 = 108 € (oltre 100 €); il movimento di novembre e il buyback non contano.
  movimenti = [mov(WA, '2026-12-02T10:00:00Z', 70_000_000), mov(WA, '2026-12-10T10:00:00Z', 50_000_000), mov(WA, '2026-11-20T10:00:00Z', 500_000_000), mov(WA, '2026-12-11T10:00:00Z', 900_000_000, 'collector_crypt', 'buyback')];
  preferenze = new Map([[UTENTE_A, { lingua: 'it', consensoEmail: true, consensoPush: true }]]);
  iscrizioni = [];
  email = [];
  push = [];
  avvisati = [];
  eliminate = [];
  chiestiDal = [];
});

describe('POST avvisi', () => {
  it("invia l'email al superamento del limite e segna l'avviso", async () => {
    const { stato, corpo } = await esegui();
    expect(stato).toBe(200);
    expect(corpo).toEqual({ limiti: 1, avvisati: 1, senzaConsenso: 0, errori: 0 });
    expect(email).toHaveLength(1);
    expect(email[0]!.a).toBe('a@esempio.it');
    expect(email[0]!.testo).toContain('Hai raggiunto il limite di 100,00 € che hai impostato per dicembre.');
    expect(email[0]!.testo).toContain('108,00 €');
    expect(email[0]!.idempotenza).toBe('limite-l-a-2026-11-30T23:00:00.000Z');
    expect(avvisati).toEqual([['l-a', ORA.toISOString()]]);
    expect(chiestiDal[0]).toEqual(new Date('2026-11-30T23:00:00.000Z'));
  });
  it('sotto la soglia non invia nulla', async () => {
    limiti = [limite({ importoEur: 200 })];
    expect((await esegui()).corpo).toEqual({ limiti: 1, avvisati: 0, senzaConsenso: 0, errori: 0 });
    expect(email).toHaveLength(0);
    expect(avvisati).toHaveLength(0);
  });
  it('non avvisa due volte nello stesso periodo', async () => {
    limiti = [limite({ ultimoAvviso: '2026-12-05T00:00:00Z' })];
    await esegui();
    expect(email).toHaveLength(0);
  });
  it('rispetta il limite per piattaforma', async () => {
    limiti = [limite({ piattaforma: 'courtyard' })];
    await esegui();
    expect(email).toHaveLength(0);
  });
  it('senza consenso non invia e non segna, così l\'avviso parte se il consenso arriva', async () => {
    preferenze.set(UTENTE_A, { lingua: 'it', consensoEmail: false, consensoPush: true });
    expect((await esegui()).corpo).toMatchObject({ avvisati: 0, senzaConsenso: 1 });
    expect(email).toHaveLength(0);
    expect(avvisati).toHaveLength(0);
    preferenze.clear();
    expect((await esegui()).corpo).toMatchObject({ avvisati: 0, senzaConsenso: 1 });
  });
  it('push: invia a tutte le iscrizioni ed elimina quelle scadute', async () => {
    limiti = [limite({ canale: 'push' })];
    iscrizioni = [
      { id: 'ok', endpoint: 'https://push.example/ok', p256dh: 'p', auth: 'a' },
      { id: 'scaduta', endpoint: 'https://push.example/scaduta', p256dh: 'p', auth: 'a' },
    ];
    expect((await esegui()).corpo).toMatchObject({ avvisati: 1 });
    expect(push).toHaveLength(2);
    expect(JSON.parse(push[0]!.contenuto)).toMatchObject({ titolo: 'Limite di spesa raggiunto', url: `${APP_URL}/app/limiti`, tag: 'limite-l-a' });
    expect(eliminate).toEqual(['scaduta']);
    expect(avvisati).toHaveLength(1);
  });
  it('push senza iscrizioni valide: non segna l\'avviso', async () => {
    limiti = [limite({ canale: 'push' })];
    iscrizioni = [{ id: 'scaduta', endpoint: 'https://push.example/scaduta', p256dh: 'p', auth: 'a' }];
    expect((await esegui()).corpo).toMatchObject({ avvisati: 0, errori: 1 });
    expect(avvisati).toHaveLength(0);
  });
  it("un errore su un limite non ferma gli altri e l'email usa la lingua dell'utente", async () => {
    limiti = [limite({ id: 'l-b', utente: UTENTE_B }), limite()];
    preferenze.set(UTENTE_B, { lingua: 'en', consensoEmail: true, consensoPush: false });
    const { corpo } = await esegui();
    // B ha il wallet condiviso WA ma nessuna email: errore; A riceve l'avviso.
    expect(corpo).toEqual({ limiti: 2, avvisati: 1, senzaConsenso: 0, errori: 1 });
    expect(avvisati.map(([id]) => id)).toEqual(['l-a']);
  });
  it("con un'email inviata in inglese", async () => {
    preferenze.set(UTENTE_A, { lingua: 'en', consensoEmail: true, consensoPush: false });
    await esegui();
    expect(email[0]!.oggetto).toBe('You have reached your spending limit');
  });
  it('senza provider email configurato: errore sul limite, nessuna segnatura', async () => {
    expect((await esegui(prepara({ conEmail: false }))).corpo).toMatchObject({ avvisati: 0, errori: 1 });
    expect(avvisati).toHaveLength(0);
  });
  it('solo con la chiave service role', async () => {
    const r = await esegui(prepara(), 'altro');
    expect(r.stato).toBe(401);
    expect(r.corpo.errore.codice).toBe('non_autenticato');
    expect((await prepara()(richiesta('POST'))).status).toBe(401);
    expect(email).toHaveLength(0);
  });
});
