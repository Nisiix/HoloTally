import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { ErroreStripe, codificaForm, creaClientStripe, verificaFirmaWebhook } from './stripe.ts';

describe('codifica form-urlencoded per Stripe', () => {
  it('codifica oggetti annidati, liste, numeri e booleani; omette null e undefined', () => {
    const testo = codificaForm({
      mode: 'subscription',
      line_items: [{ price: 'price_1', quantity: 1 }],
      subscription_data: { trial_period_days: 14, metadata: { utente: 'u 1' } },
      vuoto: undefined,
      nullo: null,
      flag: true,
    });
    expect(decodeURIComponent(testo).split('&')).toEqual([
      'mode=subscription',
      'line_items[0][price]=price_1',
      'line_items[0][quantity]=1',
      'subscription_data[trial_period_days]=14',
      'subscription_data[metadata][utente]=u 1',
      'flag=true',
    ]);
    expect(testo).toContain('line_items%5B0%5D%5Bprice%5D=price_1');
  });
});

describe('client REST di Stripe', () => {
  it('invia la chiave, il corpo form e la chiave di idempotenza', async () => {
    let visto: { url: string; init: RequestInit } | null = null;
    const fetchFinto: typeof fetch = async (url, init) => {
      visto = { url: String(url), init: init! };
      return Response.json({ id: 'cus_1' });
    };
    const stripe = creaClientStripe({ chiave: 'sk_test_x', fetch: fetchFinto });
    const r = await stripe.richiesta<{ id: string }>('POST', '/v1/customers', { metadata: { utente: 'u1' } }, { idempotenza: 'cliente-u1' });
    expect(r.id).toBe('cus_1');
    expect(visto!.url).toBe('https://api.stripe.com/v1/customers');
    const h = new Headers(visto!.init.headers);
    expect(h.get('authorization')).toBe('Bearer sk_test_x');
    expect(h.get('content-type')).toBe('application/x-www-form-urlencoded');
    expect(h.get('idempotency-key')).toBe('cliente-u1');
    expect(visto!.init.body).toBe('metadata%5Butente%5D=u1');
  });
  it('per GET e DELETE non invia corpo', async () => {
    let init: RequestInit | undefined;
    const stripe = creaClientStripe({ chiave: 'k', fetch: async (_u, i) => { init = i; return Response.json({}); } });
    await stripe.richiesta('GET', '/v1/subscriptions/sub_1');
    expect(init!.body).toBeUndefined();
  });
  it('trasforma le risposte di errore in ErroreStripe con stato, tipo e codice', async () => {
    const stripe = creaClientStripe({
      chiave: 'k',
      fetch: async () => Response.json({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such sub' } }, { status: 404 }),
    });
    const e = await stripe.richiesta('GET', '/v1/subscriptions/x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreStripe);
    expect(e).toMatchObject({ stato: 404, tipo: 'invalid_request_error', codiceStripe: 'resource_missing' });
  });
});

describe('firma dei webhook di Stripe', () => {
  const segreto = 'whsec_prova';
  const payload = '{"id":"evt_1","type":"checkout.session.completed"}';
  const firma = (t: number, corpo = payload, chiave = segreto) => createHmac('sha256', chiave).update(`${t}.${corpo}`).digest('hex');
  const ora = 1_765_700_000;

  it('accetta una firma valida nella tolleranza', async () => {
    expect(await verificaFirmaWebhook(payload, `t=${ora},v1=${firma(ora)}`, segreto, ora + 60)).toBe(true);
  });
  it('accetta se almeno una delle firme v1 è valida (rotazione del segreto)', async () => {
    expect(await verificaFirmaWebhook(payload, `t=${ora},v1=${firma(ora, payload, 'vecchio')},v1=${firma(ora)},v0=abc`, segreto, ora)).toBe(true);
  });
  it('rifiuta payload modificato, segreto diverso e firme v0', async () => {
    expect(await verificaFirmaWebhook(payload + ' ', `t=${ora},v1=${firma(ora)}`, segreto, ora)).toBe(false);
    expect(await verificaFirmaWebhook(payload, `t=${ora},v1=${firma(ora, payload, 'altro')}`, segreto, ora)).toBe(false);
    expect(await verificaFirmaWebhook(payload, `t=${ora},v0=${firma(ora)}`, segreto, ora)).toBe(false);
  });
  it('rifiuta firme fuori dalla tolleranza di 5 minuti', async () => {
    expect(await verificaFirmaWebhook(payload, `t=${ora},v1=${firma(ora)}`, segreto, ora + 301)).toBe(false);
    expect(await verificaFirmaWebhook(payload, `t=${ora},v1=${firma(ora)}`, segreto, ora - 301)).toBe(false);
    expect(await verificaFirmaWebhook(payload, `t=${ora},v1=${firma(ora)}`, segreto, ora + 300)).toBe(true);
  });
  it('rifiuta intestazioni assenti o malformate', async () => {
    expect(await verificaFirmaWebhook(payload, null, segreto, ora)).toBe(false);
    expect(await verificaFirmaWebhook(payload, 'garbage', segreto, ora)).toBe(false);
    expect(await verificaFirmaWebhook(payload, `t=abc,v1=${firma(ora)}`, segreto, ora)).toBe(false);
    expect(await verificaFirmaWebhook(payload, `v1=${firma(ora)}`, segreto, ora)).toBe(false);
  });
});
