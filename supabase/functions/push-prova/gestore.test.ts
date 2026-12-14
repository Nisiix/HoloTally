import { beforeEach, describe, expect, it } from 'vitest';
import { creaGestorePushProva } from './gestore.ts';
import type { IscrizionePush } from '../_shared/push.ts';
import { APP_URL, BASE, UTENTE_A, autenticaFinta, contatoreInMemoria, leggi, richiesta } from '../_shared/per-i-test.ts';

let iscrizioni: IscrizionePush[];
let inviate: { id: string; contenuto: string }[];
let eliminate: string[];
let lettePer: string[];

function prepara(conPush = true, lingua: 'it' | 'en' = 'it') {
  return creaGestorePushProva({
    ...BASE,
    autentica: autenticaFinta,
    contatore: contatoreInMemoria(),
    appUrl: APP_URL,
    push: conPush ? { invia: async (i, contenuto) => { inviate.push({ id: i.id, contenuto }); return i.id === 'vecchia' ? 'scaduta' : 'inviata'; } } : null,
    repo: {
      iscrizioniPush: async (u) => { lettePer.push(u); return iscrizioni; },
      eliminaIscrizione: async (id) => { eliminate.push(id); },
      lingua: async () => lingua,
    },
  });
}
const invia = (g = prepara(), token = 'tok-a') => g(richiesta('POST', undefined, { token })).then(leggi);

beforeEach(() => {
  iscrizioni = [
    { id: 'nuova', endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
    { id: 'vecchia', endpoint: 'https://push.example/2', p256dh: 'p', auth: 'a' },
  ];
  inviate = [];
  eliminate = [];
  lettePer = [];
});

describe('POST push-prova', () => {
  it("invia una notifica di prova a tutte le iscrizioni dell'utente ed elimina le scadute", async () => {
    const { stato, corpo } = await invia();
    expect(stato).toBe(200);
    expect(corpo).toEqual({ inviate: 1, scadute: 1 });
    expect(lettePer).toEqual([UTENTE_A]);
    expect(eliminate).toEqual(['vecchia']);
    expect(JSON.parse(inviate[0]!.contenuto)).toEqual({
      titolo: 'Notifica di prova', testo: 'Le notifiche di HoloTally funzionano su questo dispositivo.', url: `${APP_URL}/app/impostazioni`, tag: 'prova',
    });
  });
  it("usa la lingua dell'utente", async () => {
    await invia(prepara(true, 'en'));
    expect(JSON.parse(inviate[0]!.contenuto).titolo).toBe('Test notification');
  });
  it('senza iscrizioni: non_trovato', async () => {
    iscrizioni = [];
    expect((await invia()).corpo.errore.codice).toBe('non_trovato');
  });
  it('senza chiavi VAPID: servizio_non_configurato', async () => {
    expect((await invia(prepara(false))).corpo.errore.codice).toBe('servizio_non_configurato');
  });
  it("al massimo 5 prove all'ora", async () => {
    const g = prepara();
    for (let i = 0; i < 5; i++) expect((await invia(g)).stato).toBe(200);
    expect((await invia(g)).corpo.errore.codice).toBe('troppe_richieste');
  });
  it('senza accesso: non_autenticato', async () => {
    expect((await invia(prepara(), '')).stato).toBe(401);
  });
});
