import { describe, expect, it } from 'vitest';
import { creaGestoreStripePortale } from './gestore.ts';
import type { Abbonamento } from '../_shared/abbonamenti.ts';
import { APP_URL, BASE, autenticaFinta, leggi, richiesta } from '../_shared/per-i-test.ts';
import { stripeFinto } from '../_shared/per-i-test-stripe.ts';

const CON_CLIENTE: Abbonamento = { stato: 'active', intervallo: 'mese', scadenza: null, provaFino: null, provaUsata: true, stripeCustomer: 'cus_1', stripeSubscription: 'sub_1' };

function prepara(abbonamento: Abbonamento | null, conStripe = true) {
  const s = stripeFinto({ 'POST /v1/billing_portal/sessions': { url: 'https://billing.stripe.com/p/session/1' } });
  const gestore = creaGestoreStripePortale({
    ...BASE,
    autentica: autenticaFinta,
    repo: { leggi: async () => abbonamento, salvaCliente: async () => {} },
    stripe: conStripe ? s.client : null,
    appUrl: APP_URL,
  });
  return { gestore, richieste: s.richieste };
}

describe('POST stripe-portale', () => {
  it("apre il portale clienti con ritorno sull'app", async () => {
    const { gestore, richieste } = prepara(CON_CLIENTE);
    const { stato, corpo } = await leggi(await gestore(richiesta('POST', undefined, { token: 'tok-a' })));
    expect(stato).toBe(200);
    expect(corpo).toEqual({ url: 'https://billing.stripe.com/p/session/1' });
    expect(richieste[0]!.parametri).toEqual({ customer: 'cus_1', return_url: `${APP_URL}/app/impostazioni` });
  });
  it('senza cliente Stripe: non_trovato', async () => {
    const { gestore } = prepara(null);
    expect((await leggi(await gestore(richiesta('POST', undefined, { token: 'tok-a' })))).corpo.errore.codice).toBe('non_trovato');
  });
  it('senza Stripe configurato: servizio_non_configurato', async () => {
    const { gestore } = prepara(CON_CLIENTE, false);
    expect((await leggi(await gestore(richiesta('POST', undefined, { token: 'tok-a' })))).corpo.errore.codice).toBe('servizio_non_configurato');
  });
  it('senza accesso: non_autenticato', async () => {
    const { gestore } = prepara(CON_CLIENTE);
    expect((await gestore(richiesta('POST'))).status).toBe(401);
  });
});
