import { beforeEach, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { creaGestoreStripeWebhook, type DatiAbbonamento } from './gestore.ts';
import { BASE, UTENTE_A, UTENTE_B, leggi, richiesta } from '../_shared/per-i-test.ts';
import { stripeFinto } from '../_shared/per-i-test-stripe.ts';

const SEGRETO = 'whsec_prova';
const ORA = new Date('2026-12-14T10:00:00Z');
const T = Math.floor(ORA.getTime() / 1000);
const FINE_PERIODO = 1_768_400_000; // 2026-01-14

const sottoscrizione = (o: Record<string, unknown> = {}) => ({
  id: 'sub_1', object: 'subscription', customer: 'cus_1', status: 'trialing', metadata: { utente: UTENTE_A },
  trial_start: T, trial_end: T + 14 * 86400,
  items: { data: [{ current_period_end: FINE_PERIODO, price: { id: 'price_mese', recurring: { interval: 'month' } } }] },
  ...o,
});

let salvati: [string, DatiAbbonamento][];
let clienti: [string, string][];
let statoStripe: Record<string, unknown>;

function prepara(o: { segreto?: string | undefined; conStripe?: boolean } = {}) {
  const s = stripeFinto({ 'GET /v1/subscriptions/sub_1': () => statoStripe });
  const gestore = creaGestoreStripeWebhook({
    ...BASE,
    segreto: 'segreto' in o ? o.segreto : SEGRETO,
    stripe: o.conStripe === false ? null : s.client,
    repo: {
      utenteDaCliente: async (c) => (c === 'cus_b' ? UTENTE_B : null),
      aggiornaAbbonamento: async (u, dati) => { salvati.push([u, dati]); },
      salvaCliente: async (u, c) => { clienti.push([u, c]); },
    },
    ora: () => ORA,
  });
  return { gestore, richieste: s.richieste };
}

function evento(tipo: string, oggetto: unknown, firma?: string) {
  const corpo = JSON.stringify({ id: 'evt_1', type: tipo, data: { object: oggetto } });
  const intestazione = firma ?? `t=${T},v1=${createHmac('sha256', SEGRETO).update(`${T}.${corpo}`).digest('hex')}`;
  return richiesta('POST', corpo, { intestazioni: { 'Stripe-Signature': intestazione } });
}

beforeEach(() => {
  salvati = [];
  clienti = [];
  statoStripe = sottoscrizione();
});

const ATTESO_PROVA: DatiAbbonamento = {
  stato: 'trialing', intervallo: 'mese', scadenza: new Date(FINE_PERIODO * 1000).toISOString(),
  stripeCustomer: 'cus_1', stripeSubscription: 'sub_1', provaUsata: true,
};

describe('POST stripe-webhook', () => {
  it('checkout.session.completed: collega cliente e abbonamento all\'utente con lo stato letto da Stripe', async () => {
    const { gestore, richieste } = prepara();
    const sessione = { id: 'cs_1', mode: 'subscription', client_reference_id: UTENTE_A, customer: 'cus_1', subscription: 'sub_1' };
    const { stato, corpo } = await leggi(await gestore(evento('checkout.session.completed', sessione)));
    expect(stato).toBe(200);
    expect(corpo).toEqual({ ricevuto: true });
    expect(richieste.map((r) => `${r.metodo} ${r.percorso}`)).toEqual(['GET /v1/subscriptions/sub_1']);
    expect(salvati).toEqual([[UTENTE_A, ATTESO_PROVA]]);
  });
  it('customer.subscription.updated: aggiorna stato, intervallo annuale e scadenza (anche dal campo storico)', async () => {
    statoStripe = sottoscrizione({ status: 'active', trial_start: null, trial_end: null, current_period_end: FINE_PERIODO + 100, items: { data: [{ price: { recurring: { interval: 'year' } } }] } });
    const { gestore } = prepara();
    await gestore(evento('customer.subscription.updated', sottoscrizione()));
    expect(salvati).toEqual([[UTENTE_A, {
      stato: 'active', intervallo: 'anno', scadenza: new Date((FINE_PERIODO + 100) * 1000).toISOString(),
      stripeCustomer: 'cus_1', stripeSubscription: 'sub_1', provaUsata: false,
    }]]);
  });
  it("senza metadati trova l'utente dal cliente Stripe", async () => {
    statoStripe = sottoscrizione({ customer: 'cus_b', metadata: {} });
    const { gestore } = prepara();
    await gestore(evento('customer.subscription.created', statoStripe));
    expect(salvati[0]![0]).toBe(UTENTE_B);
  });
  it('customer.subscription.deleted: stato canceled', async () => {
    statoStripe = sottoscrizione({ status: 'canceled' });
    const { gestore } = prepara();
    await gestore(evento('customer.subscription.deleted', sottoscrizione({ status: 'canceled' })));
    expect(salvati[0]![1].stato).toBe('canceled');
  });
  it('senza chiave Stripe usa i dati dell\'evento', async () => {
    const { gestore, richieste } = prepara({ conStripe: false });
    await gestore(evento('customer.subscription.updated', sottoscrizione({ status: 'past_due' })));
    expect(richieste).toHaveLength(0);
    expect(salvati[0]![1].stato).toBe('past_due');
  });
  it('è idempotente: lo stesso evento due volte scrive lo stesso stato', async () => {
    const { gestore } = prepara();
    await gestore(evento('customer.subscription.updated', sottoscrizione()));
    await gestore(evento('customer.subscription.updated', sottoscrizione()));
    expect(salvati).toHaveLength(2);
    expect(salvati[0]).toEqual(salvati[1]);
  });
  it('checkout senza abbonamento: salva solo il cliente; checkout di altro tipo: ignorato', async () => {
    const { gestore } = prepara();
    await gestore(evento('checkout.session.completed', { mode: 'subscription', client_reference_id: UTENTE_A, customer: 'cus_1', subscription: null }));
    await gestore(evento('checkout.session.completed', { mode: 'payment', client_reference_id: UTENTE_A, customer: 'cus_1' }));
    expect(clienti).toEqual([[UTENTE_A, 'cus_1']]);
    expect(salvati).toEqual([]);
  });
  it('eventi non gestiti o utenti sconosciuti: risposta 200 senza scritture', async () => {
    const { gestore } = prepara();
    expect((await gestore(evento('invoice.paid', { id: 'in_1' }))).status).toBe(200);
    statoStripe = sottoscrizione({ customer: 'cus_ignoto', metadata: {} });
    expect((await gestore(evento('customer.subscription.updated', statoStripe))).status).toBe(200);
    expect(salvati).toEqual([]);
  });
  it('firma non valida o scaduta: firma_non_valida, nessuna scrittura', async () => {
    const { gestore } = prepara();
    const r = await leggi(await gestore(evento('customer.subscription.updated', sottoscrizione(), `t=${T},v1=00`)));
    expect(r.stato).toBe(400);
    expect(r.corpo.errore.codice).toBe('firma_non_valida');
    const senza = await gestore(richiesta('POST', '{}'));
    expect(senza.status).toBe(400);
    expect(salvati).toEqual([]);
  });
  it('senza segreto del webhook: servizio_non_configurato (Stripe riproverà)', async () => {
    const { gestore } = prepara({ segreto: undefined });
    const r = await gestore(evento('customer.subscription.updated', sottoscrizione()));
    expect(r.status).toBe(503);
  });
  it('un errore di Stripe durante la lettura risponde 500, così Stripe ritenta', async () => {
    statoStripe = new Error('stripe giù') as never;
    const { gestore } = prepara();
    expect((await gestore(evento('customer.subscription.updated', sottoscrizione()))).status).toBe(500);
  });
});
