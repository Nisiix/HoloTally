import { beforeEach, describe, expect, it } from 'vitest';
import { creaGestoreAccountElimina } from './gestore.ts';
import type { Abbonamento } from '../_shared/abbonamenti.ts';
import { ErroreStripe } from '../_shared/stripe.ts';
import { BASE, UTENTE_A, autenticaFinta, leggi, richiesta } from '../_shared/per-i-test.ts';
import { stripeFinto } from '../_shared/per-i-test-stripe.ts';

const ATTIVO: Abbonamento = { stato: 'active', intervallo: 'mese', scadenza: null, provaFino: null, provaUsata: true, stripeCustomer: 'cus_1', stripeSubscription: 'sub_1' };

let eliminati: string[];
let ordine: string[];

function prepara(abbonamento: Abbonamento | null, o: { conStripe?: boolean; rispostaStripe?: unknown } = {}) {
  const s = stripeFinto({
    'DELETE /v1/subscriptions/sub_1': () => { ordine.push('stripe'); return o.rispostaStripe ?? { id: 'sub_1', status: 'canceled' }; },
  });
  const gestore = creaGestoreAccountElimina({
    ...BASE,
    autentica: autenticaFinta,
    repo: { leggi: async () => abbonamento, salvaCliente: async () => {} },
    stripe: o.conStripe === false ? null : s.client,
    eliminaUtente: async (id) => { ordine.push('utente'); eliminati.push(id); },
  });
  return { gestore, richieste: s.richieste };
}
const invia = (g: (r: Request) => Promise<Response>, token = 'tok-a') => g(richiesta('POST', undefined, { token })).then(leggi);

beforeEach(() => {
  eliminati = [];
  ordine = [];
});

describe('POST account-elimina', () => {
  it("annulla l'abbonamento Stripe, poi elimina l'utente", async () => {
    const { gestore, richieste } = prepara(ATTIVO);
    const { stato, corpo } = await invia(gestore);
    expect(stato).toBe(200);
    expect(corpo).toEqual({ ok: true });
    expect(richieste.map((r) => `${r.metodo} ${r.percorso}`)).toEqual(['DELETE /v1/subscriptions/sub_1']);
    expect(ordine).toEqual(['stripe', 'utente']);
    expect(eliminati).toEqual([UTENTE_A]);
  });
  it('senza abbonamento o con abbonamento già chiuso elimina subito', async () => {
    const senza = prepara(null);
    expect((await invia(senza.gestore)).corpo).toEqual({ ok: true });
    expect(senza.richieste).toHaveLength(0);
    const chiuso = prepara({ ...ATTIVO, stato: 'canceled' });
    await invia(chiuso.gestore);
    expect(chiuso.richieste).toHaveLength(0);
    expect(eliminati).toEqual([UTENTE_A, UTENTE_A]);
  });
  it('se Stripe non trova più l\'abbonamento prosegue', async () => {
    const { gestore } = prepara(ATTIVO, { rispostaStripe: new ErroreStripe(404, 'invalid_request_error', 'resource_missing') });
    expect((await invia(gestore)).corpo).toEqual({ ok: true });
    expect(eliminati).toEqual([UTENTE_A]);
  });
  it("se Stripe fallisce non elimina l'account (resterebbe un abbonamento attivo)", async () => {
    const { gestore } = prepara(ATTIVO, { rispostaStripe: new ErroreStripe(500, 'api_error', null) });
    expect((await invia(gestore)).stato).toBe(500);
    expect(eliminati).toEqual([]);
  });
  it('abbonamento attivo ma Stripe non configurato: servizio_non_configurato, nessuna eliminazione', async () => {
    const { gestore } = prepara(ATTIVO, { conStripe: false });
    expect((await invia(gestore)).corpo.errore.codice).toBe('servizio_non_configurato');
    expect(eliminati).toEqual([]);
  });
  it('senza accesso: non_autenticato', async () => {
    expect((await invia(prepara(null).gestore, '')).stato).toBe(401);
    expect(eliminati).toEqual([]);
  });
});
