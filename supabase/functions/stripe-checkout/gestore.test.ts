import { beforeEach, describe, expect, it } from 'vitest';
import { creaGestoreStripeCheckout } from './gestore.ts';
import type { Abbonamento } from '../_shared/abbonamenti.ts';
import { APP_URL, BASE, UTENTE_A, autenticaFinta, leggi, richiesta } from '../_shared/per-i-test.ts';
import { stripeFinto } from '../_shared/per-i-test-stripe.ts';

let abbonamento: Abbonamento | null;
let clientiSalvati: [string, string][];
let proAttivo: boolean;

const VUOTO: Abbonamento = { stato: null, intervallo: null, scadenza: null, provaFino: null, provaUsata: false, stripeCustomer: null, stripeSubscription: null };

function prepara(o: { stripe?: boolean; prezzi?: { mese?: string; anno?: string } } = {}) {
  const s = stripeFinto({
    'POST /v1/customers': { id: 'cus_nuovo' },
    'POST /v1/checkout/sessions': { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' },
    'POST /v1/billing_portal/sessions': { url: 'https://billing.stripe.com/p/session/1' },
  });
  const gestore = creaGestoreStripeCheckout({
    ...BASE,
    autentica: autenticaFinta,
    proAttivo: async () => proAttivo,
    repo: {
      leggi: async () => abbonamento,
      salvaCliente: async (u, c) => { clientiSalvati.push([u, c]); },
    },
    stripe: o.stripe === false ? null : s.client,
    prezzi: o.prezzi ?? { mese: 'price_mese', anno: 'price_anno' },
    appUrl: APP_URL,
  });
  return { gestore, richieste: s.richieste };
}
const invia = (g: (r: Request) => Promise<Response>, corpo: unknown, token = 'tok-a') => g(richiesta('POST', corpo, { token })).then(leggi);

beforeEach(() => {
  abbonamento = null;
  clientiSalvati = [];
  proAttivo = true;
});

describe('POST stripe-checkout', () => {
  it('crea il cliente Stripe, lo salva e apre il checkout con 14 giorni di prova', async () => {
    const { gestore, richieste } = prepara();
    const { stato, corpo } = await invia(gestore, { intervallo: 'anno' });
    expect(stato).toBe(200);
    expect(corpo).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_1' });
    expect(richieste[0]).toEqual({
      metodo: 'POST', percorso: '/v1/customers', idempotenza: `cliente-${UTENTE_A}`,
      parametri: { email: 'a@esempio.it', metadata: { utente: UTENTE_A } },
    });
    expect(clientiSalvati).toEqual([[UTENTE_A, 'cus_nuovo']]);
    expect(richieste[1]).toMatchObject({ metodo: 'POST', percorso: '/v1/checkout/sessions' });
    expect(richieste[1]!.parametri).toEqual({
      mode: 'subscription',
      customer: 'cus_nuovo',
      client_reference_id: UTENTE_A,
      line_items: [{ price: 'price_anno', quantity: 1 }],
      success_url: `${APP_URL}/app/impostazioni?checkout=completato`,
      cancel_url: `${APP_URL}/app/impostazioni?checkout=annullato`,
      metadata: { utente: UTENTE_A },
      subscription_data: { metadata: { utente: UTENTE_A }, trial_period_days: 14 },
    });
  });
  it('riusa il cliente esistente e non offre la prova se già usata', async () => {
    abbonamento = { ...VUOTO, provaUsata: true, stripeCustomer: 'cus_vecchio' };
    const { gestore, richieste } = prepara();
    await invia(gestore, { intervallo: 'mese' });
    expect(richieste.map((r) => r.percorso)).toEqual(['/v1/checkout/sessions']);
    expect(richieste[0]!.parametri).toMatchObject({ customer: 'cus_vecchio', line_items: [{ price: 'price_mese', quantity: 1 }] });
    expect((richieste[0]!.parametri!.subscription_data as Record<string, unknown>).trial_period_days).toBeUndefined();
    expect(clientiSalvati).toEqual([]);
  });
  it('con un abbonamento già in corso apre il portale invece di un secondo checkout', async () => {
    abbonamento = { ...VUOTO, stato: 'active', stripeCustomer: 'cus_1', stripeSubscription: 'sub_1' };
    const { gestore, richieste } = prepara();
    const { corpo } = await invia(gestore, { intervallo: 'mese' });
    expect(corpo).toEqual({ url: 'https://billing.stripe.com/p/session/1' });
    expect(richieste.map((r) => r.percorso)).toEqual(['/v1/billing_portal/sessions']);
  });
  it('Pro non ancora attivo: pro_non_attivo', async () => {
    proAttivo = false;
    const { gestore, richieste } = prepara();
    const { stato, corpo } = await invia(gestore, { intervallo: 'mese' });
    expect(stato).toBe(403);
    expect(corpo.errore.codice).toBe('pro_non_attivo');
    expect(richieste).toHaveLength(0);
  });
  it('intervallo non valido: input_non_valido', async () => {
    const { gestore } = prepara();
    expect((await invia(gestore, { intervallo: 'settimana' })).corpo.errore.codice).toBe('input_non_valido');
    expect((await invia(gestore, {})).corpo.errore.codice).toBe('input_non_valido');
  });
  it('Stripe o prezzo non configurati: servizio_non_configurato', async () => {
    expect((await invia(prepara({ stripe: false }).gestore, { intervallo: 'mese' })).corpo.errore.codice).toBe('servizio_non_configurato');
    expect((await invia(prepara({ prezzi: { mese: 'p' } }).gestore, { intervallo: 'anno' })).corpo.errore.codice).toBe('servizio_non_configurato');
  });
  it('senza accesso: non_autenticato', async () => {
    expect((await invia(prepara().gestore, { intervallo: 'mese' }, '')).corpo.errore.codice).toBe('non_autenticato');
  });
});
