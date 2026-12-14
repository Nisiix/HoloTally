/**
 * /api/funzioni/* e /api/stripe-webhook: i gestori di supabase/functions con le dipendenze del
 * Worker (D1, sessione da cookie, fetch finta). Nessuna chiamata di rete.
 */
import { describe, expect, it } from 'vitest';
import { ed25519 } from '@noble/curves/ed25519.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { base58 } from '@scure/base';
import { hmacSha256Hex } from '../../supabase/functions/_shared/cripto.ts';
import { inBase64Url } from '../../supabase/functions/_shared/vapid.ts';
import { LIMITE_TRANSAZIONI, segnaParziale } from '../src/servizi/anteprima.ts';
import { attivaPro } from './d1.ts';
import { SOL_1 } from './aiuti.ts';
import { corpo, creaBanco, type ChiamataEsterna } from './api.ts';

type Errore = { errore: { codice: string } };

describe('anteprima (senza accesso)', () => {
  /** RPC Solana finto: nessun conto USDC, `n` firme per conto, transazioni vuote. */
  function rpcSolana(n: number) {
    return (c: ChiamataEsterna) => {
      const { method, params, id } = JSON.parse(c.corpo) as { method: string; params: unknown[]; id: number };
      const risultato =
        method === 'getTokenAccountsByOwner'
          ? { value: [] }
          : method === 'getSignaturesForAddress'
            ? Array.from({ length: Math.min(n, (params[1] as { limit: number }).limit) }, (_, i) => ({ signature: `firma${i}`, err: null, blockTime: 1 }))
            : { slot: 1, blockTime: 1_765_000_000, meta: { err: null, preTokenBalances: [], postTokenBalances: [], innerInstructions: [], logMessages: [] },
                transaction: { signatures: ['x'], message: { accountKeys: [], instructions: [] } } };
      return Response.json({ jsonrpc: '2.0', id, result: risultato });
    };
  }

  it('legge al massimo le ultime LIMITE_TRANSAZIONI firme e risponde sempre parziale con i conteggi', async () => {
    const b = creaBanco({ SOLANA_RPC_URL: 'https://rpc.solana.esempio/chiave' });
    b.risposte.set('rpc.solana.esempio', rpcSolana(500));
    const r = await b.richiesta('POST', '/api/funzioni/anteprima', { corpo: { indirizzo: SOL_1 } });
    expect(r.status).toBe(200);
    const dati = await corpo<{ parziale: boolean; limiteTransazioni: number; transazioni: number; movimenti: unknown[]; chainLette: string[] }>(r);
    expect(dati).toMatchObject({ parziale: true, limiteTransazioni: LIMITE_TRANSAZIONI });
    expect(typeof dati.transazioni).toBe('number');
    const metodi = b.chiamate.map((c) => JSON.parse(c.corpo) as { method: string; params: unknown[] });
    const firme = metodi.filter((m) => m.method === 'getSignaturesForAddress');
    expect(firme.length).toBeGreaterThan(0);
    for (const f of firme) expect((f.params[1] as { limit: number }).limit).toBe(LIMITE_TRANSAZIONI);
    // Entro le 50 richieste esterne del piano gratuito.
    expect(b.chiamate.length).toBeLessThanOrEqual(45);
  });

  it('conteggio delle transazioni distinte', () => {
    expect(segnaParziale({ movimenti: [{ tx: 'a' }, { tx: 'a' }, { tx: 'b' }], parziale: false, chainLette: ['solana'] })).toMatchObject({
      parziale: true,
      transazioni: 2,
    });
  });

  it('limite di 5 richieste all\'ora per IP, con l\'IP salvato solo come HMAC', async () => {
    const b = creaBanco({ SOLANA_RPC_URL: 'https://rpc.solana.esempio' });
    b.risposte.set('rpc.solana.esempio', rpcSolana(0));
    const invia = () => b.richiesta('POST', '/api/funzioni/anteprima', { corpo: { indirizzo: SOL_1 }, intestazioni: { 'cf-connecting-ip': '192.0.2.9' } });
    for (let i = 0; i < 5; i++) expect((await invia()).status).toBe(200);
    expect((await invia()).status).toBe(429);
    const chiavi = (await b.db.prepare('select chiave from limiti_richieste').all<{ chiave: string }>()).results.map((x) => x.chiave);
    expect(chiavi.join()).not.toContain('192.0.2.9');
    expect(chiavi).toContain(`anteprima:${await hmacSha256Hex('sale-di-prova', '192.0.2.9')}`);
  });

  it('indirizzo non valido: 400; RPC non configurato: 503', async () => {
    const b = creaBanco();
    expect((await b.richiesta('POST', '/api/funzioni/anteprima', { corpo: { indirizzo: 'xyz' } })).status).toBe(400);
    expect((await b.richiesta('POST', '/api/funzioni/anteprima', { corpo: { indirizzo: SOL_1 } })).status).toBe(503);
    expect((await b.richiesta('GET', '/api/funzioni/anteprima')).status).toBe(405);
  });
});

describe('certificato', () => {
  it('PSA non raggiungibile o senza token: certificato null e carte indicizzate', async () => {
    const b = creaBanco({ PSA_API_TOKEN: 'psa' });
    b.risposte.set('api.psacard.com', () => new Response('', { status: 404 }));
    const r = await b.richiesta('POST', '/api/funzioni/certificato', { corpo: { grader: 'psa', numero: '12345678' } });
    expect(await corpo(r)).toEqual({ certificato: null, carte: [] });
    expect(b.chiamate[0]!.intestazioni.get('Authorization')).toBe('bearer psa');
    expect((await b.richiesta('POST', '/api/funzioni/certificato', { corpo: { grader: 'BGS', numero: '1' } })).status).toBe(400);
  });
});

describe('collegamento di un wallet verificato', () => {
  it('nonce e firma Solana: il wallet diventa verificato', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('a@esempio.it');
    const segreta = ed25519.utils.randomSecretKey();
    const indirizzo = base58.encode(ed25519.getPublicKey(segreta));
    const n = await b.richiesta('POST', '/api/funzioni/wallet-nonce', { cookie, corpo: { indirizzo } });
    expect(n.status).toBe(200);
    const { nonceId, messaggio, famiglia } = await corpo<{ nonceId: string; messaggio: string; famiglia: string }>(n);
    expect(famiglia).toBe('solana');
    expect(messaggio).toContain('holotally.esempio.dev');

    const altro = await b.accedi('b@esempio.it');
    const firma = base58.encode(ed25519.sign(utf8ToBytes(messaggio), segreta));
    const rubata = await b.richiesta('POST', '/api/funzioni/wallet-verifica', { cookie: altro.cookie, corpo: { nonceId, firma } });
    expect((await corpo<Errore>(rubata)).errore.codice).toBe('non_trovato');

    const v = await b.richiesta('POST', '/api/funzioni/wallet-verifica', { cookie, corpo: { nonceId, firma, etichetta: 'Mio' } });
    expect(v.status).toBe(200);
    expect((await corpo<{ wallet: { stato: string; indirizzo: string } }>(v)).wallet).toMatchObject({ stato: 'verificato', indirizzo });
    const ancora = await b.richiesta('POST', '/api/funzioni/wallet-verifica', { cookie, corpo: { nonceId, firma } });
    expect(ancora.status).toBe(410);
  });

  it('oltre il massimo del piano: 409 limite_wallet', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('a@esempio.it');
    await b.richiesta('POST', '/api/dati/wallet', { cookie, corpo: { indirizzo: SOL_1 } });
    await b.richiesta('POST', '/api/dati/wallet', { cookie, corpo: { indirizzo: '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed' } });
    const segreta = ed25519.utils.randomSecretKey();
    const indirizzo = base58.encode(ed25519.getPublicKey(segreta));
    const { nonceId, messaggio } = await corpo<{ nonceId: string; messaggio: string }>(
      await b.richiesta('POST', '/api/funzioni/wallet-nonce', { cookie, corpo: { indirizzo } }),
    );
    const r = await b.richiesta('POST', '/api/funzioni/wallet-verifica', {
      cookie,
      corpo: { nonceId, firma: base58.encode(ed25519.sign(utf8ToBytes(messaggio), segreta)) },
    });
    expect(r.status).toBe(409);
    expect((await corpo<Errore>(r)).errore.codice).toBe('limite_wallet');
  });
});

describe('notifica push di prova', () => {
  async function chiaviVapid() {
    const k = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const pubblica = inBase64Url(new Uint8Array((await crypto.subtle.exportKey('raw', k.publicKey)) as ArrayBuffer));
    const privata = ((await crypto.subtle.exportKey('jwk', k.privateKey)) as JsonWebKey).d!;
    return { pubblica, privata };
  }

  it('invia a tutte le iscrizioni ed elimina quelle scadute', async () => {
    const v = await chiaviVapid();
    const b = creaBanco({ VAPID_PUBLIC_KEY: v.pubblica, VAPID_PRIVATE_KEY: v.privata, VAPID_SUBJECT: 'mailto:avvisi@esempio.dev' });
    const { cookie } = await b.accedi('a@esempio.it');
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const p256dh = inBase64Url(new Uint8Array((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer));
    const auth = inBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    await b.richiesta('PUT', '/api/dati/iscrizioni-push', { cookie, corpo: { endpoint: 'https://push.esempio/viva', p256dh, auth } });
    await b.richiesta('PUT', '/api/dati/iscrizioni-push', { cookie, corpo: { endpoint: 'https://scaduto.esempio/x', p256dh, auth } });
    b.risposte.set('push.esempio', () => new Response(null, { status: 201 }));
    b.risposte.set('scaduto.esempio', () => new Response(null, { status: 410 }));

    const r = await b.richiesta('POST', '/api/funzioni/push-prova', { cookie, corpo: {} });
    expect(await corpo(r)).toEqual({ inviate: 1, scadute: 1 });
    const inviata = b.chiamate.find((c) => c.url === 'https://push.esempio/viva')!;
    expect(inviata.intestazioni.get('Content-Encoding')).toBe('aes128gcm');
    expect(inviata.intestazioni.get('Authorization')).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    expect(await b.db.prepare('select count(*) as n from iscrizioni_push').first<number>('n')).toBe(1);
  });

  it('senza chiavi VAPID: 503', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('a@esempio.it');
    expect((await b.richiesta('POST', '/api/funzioni/push-prova', { cookie, corpo: {} })).status).toBe(503);
  });
});

describe('Stripe', () => {
  const STRIPE = { STRIPE_SECRET_KEY: 'sk_test_prova', STRIPE_PRICE_MENSILE: 'price_m', STRIPE_PRICE_ANNUALE: 'price_a' };

  it('checkout: rifiutato finché il Pro non è attivo, poi crea cliente e sessione', async () => {
    const b = creaBanco(STRIPE);
    const { cookie, id } = await b.accedi('a@esempio.it');
    expect((await b.richiesta('POST', '/api/funzioni/stripe-checkout', { cookie, corpo: { intervallo: 'mese' } })).status).toBe(403);
    await attivaPro(b.db, true);
    b.risposte.set('api.stripe.com', (c) =>
      Response.json(c.url.endsWith('/v1/customers') ? { id: 'cus_1' } : { url: 'https://checkout.stripe.com/c/s_1' }),
    );
    const r = await b.richiesta('POST', '/api/funzioni/stripe-checkout', { cookie, corpo: { intervallo: 'anno' } });
    expect(await corpo(r)).toEqual({ url: 'https://checkout.stripe.com/c/s_1' });
    const sessione = b.chiamate.find((c) => c.url.endsWith('/v1/checkout/sessions'))!;
    expect(decodeURIComponent(sessione.corpo)).toContain(`client_reference_id=${id}`);
    expect(decodeURIComponent(sessione.corpo)).toContain('line_items[0][price]=price_a');
    expect(await b.db.prepare('select stripe_customer from abbonamenti where utente = ?1').bind(id).first<string>('stripe_customer')).toBe('cus_1');
    expect((await b.richiesta('POST', '/api/funzioni/stripe-checkout', { cookie, corpo: { intervallo: 'settimana' } })).status).toBe(400);
  });

  it('portale: non_trovato senza cliente Stripe', async () => {
    const b = creaBanco(STRIPE);
    const { cookie } = await b.accedi('a@esempio.it');
    expect((await b.richiesta('POST', '/api/funzioni/stripe-portale', { cookie, corpo: {} })).status).toBe(404);
  });

  describe('webhook', () => {
    async function firma(segreto: string, payload: string, t: number) {
      return `t=${t},v1=${await hmacSha256Hex(segreto, `${t}.${payload}`)}`;
    }

    it('firma assente, sbagliata o scaduta: 400 firma_non_valida e nessuna scrittura', async () => {
      const b = creaBanco({ STRIPE_WEBHOOK_SECRET: 'whsec_prova' });
      const payload = JSON.stringify({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'active' } } });
      const t = Math.floor(b.ora.valore.getTime() / 1000);
      for (const intestazione of [undefined, await firma('altro', payload, t), await firma('whsec_prova', payload, t - 3600)]) {
        const r = await b.richiesta('POST', '/api/stripe-webhook', {
          corpo: payload,
          intestazioni: intestazione ? { 'Stripe-Signature': intestazione } : {},
        });
        expect(r.status).toBe(400);
        expect((await corpo<Errore>(r)).errore.codice).toBe('firma_non_valida');
      }
      expect(await b.db.prepare('select count(*) as n from abbonamenti').first<number>('n')).toBe(0);
    });

    it('firma valida: aggiorna l\'abbonamento dell\'utente', async () => {
      const b = creaBanco({ STRIPE_WEBHOOK_SECRET: 'whsec_prova' });
      const { id } = await b.accedi('a@esempio.it');
      const payload = JSON.stringify({
        type: 'customer.subscription.created',
        data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', metadata: { utente: id }, current_period_end: 1_800_000_000,
          items: { data: [{ price: { recurring: { interval: 'month' } } }] } } },
      });
      const r = await b.richiesta('POST', '/api/stripe-webhook', {
        corpo: payload,
        intestazioni: { 'Stripe-Signature': await firma('whsec_prova', payload, Math.floor(b.ora.valore.getTime() / 1000)) },
      });
      expect(await corpo(r)).toEqual({ ricevuto: true });
      const riga = await b.db.prepare('select stato, intervallo, stripe_subscription from abbonamenti where utente = ?1').bind(id).first();
      expect(riga).toEqual({ stato: 'active', intervallo: 'mese', stripe_subscription: 'sub_1' });
    });

    it('senza segreto: 503', async () => {
      const b = creaBanco();
      expect((await b.richiesta('POST', '/api/stripe-webhook', { corpo: '{}' })).status).toBe(503);
    });
  });
});

describe('eliminazione dell\'account', () => {
  it('annulla l\'abbonamento, elimina utente e dati, cancella i cookie e chiude la sessione', async () => {
    const b = creaBanco({ STRIPE_SECRET_KEY: 'sk_test_prova' });
    const { cookie, id } = await b.accedi('a@esempio.it');
    await b.richiesta('POST', '/api/dati/wallet', { cookie, corpo: { indirizzo: SOL_1 } });
    await b.db.prepare(`insert into abbonamenti (utente, stato, stripe_subscription) values (?1, 'active', 'sub_9')`).bind(id).run();
    const r = await b.richiesta('POST', '/api/funzioni/account-elimina', { cookie, corpo: {} });
    expect(await corpo(r)).toEqual({ ok: true });
    expect(b.chiamate.some((c) => c.metodo === 'DELETE' && c.url === 'https://api.stripe.com/v1/subscriptions/sub_9')).toBe(true);
    const cancellati = r.headers.getSetCookie();
    expect(cancellati.some((c) => c.startsWith('__Secure-holotally.session_token=;') && c.includes('Max-Age=0'))).toBe(true);
    for (const tabella of ['"user"', 'session', 'wallet_utente', 'abbonamenti']) {
      expect(await b.db.prepare(`select count(*) as n from ${tabella}`).first<number>('n'), tabella).toBe(0);
    }
    expect((await b.richiesta('GET', '/api/dati/wallet', { cookie })).status).toBe(401);
  });

  it('se Stripe non annulla l\'abbonamento l\'account resta', async () => {
    const b = creaBanco({ STRIPE_SECRET_KEY: 'sk_test_prova' });
    const { cookie, id } = await b.accedi('a@esempio.it');
    await b.db.prepare(`insert into abbonamenti (utente, stato, stripe_subscription) values (?1, 'active', 'sub_9')`).bind(id).run();
    b.risposte.set('api.stripe.com', () => Response.json({ error: { type: 'api_error' } }, { status: 500 }));
    expect((await b.richiesta('POST', '/api/funzioni/account-elimina', { cookie, corpo: {} })).status).toBe(500);
    expect(await b.db.prepare('select count(*) as n from "user"').first<number>('n')).toBe(1);
  });
});
