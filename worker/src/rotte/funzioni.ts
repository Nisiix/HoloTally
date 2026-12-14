/**
 * Funzioni sotto /api/funzioni/<nome> (POST JSON) e webhook di Stripe: riusano senza modifiche i
 * gestori delle API (supabase/functions/<nome>/gestore.ts, nati come Edge Functions) con le dipendenze del Worker:
 * repository su D1, fetch con timeout, Web Crypto. L'utente viene dal cookie di sessione.
 */
import { creaGestoreAccountElimina } from '../../../supabase/functions/account-elimina/gestore.ts';
import { creaGestoreAnteprima } from '../../../supabase/functions/anteprima/gestore.ts';
import { creaGestoreCertificato } from '../../../supabase/functions/certificato/gestore.ts';
import { creaGestorePushProva } from '../../../supabase/functions/push-prova/gestore.ts';
import { creaGestoreStripeCheckout } from '../../../supabase/functions/stripe-checkout/gestore.ts';
import { creaGestoreStripePortale } from '../../../supabase/functions/stripe-portale/gestore.ts';
import { creaGestoreStripeWebhook } from '../../../supabase/functions/stripe-webhook/gestore.ts';
import { creaGestoreWalletNonce } from '../../../supabase/functions/wallet-nonce/gestore.ts';
import { creaGestoreWalletVerifica, type RepoVerifica } from '../../../supabase/functions/wallet-verifica/gestore.ts';
import type { VerificaToken } from '../../../supabase/functions/_shared/auth.ts';
import type { ConfigCors } from '../../../supabase/functions/_shared/cors.ts';
import { ErroreApi, STATO_HTTP, type CodiceErrore } from '../../../supabase/functions/_shared/http.ts';
import { valore, type Env } from '../ambiente.ts';
import { cookieDiUscita } from '../auth/index.ts';
import type { Ctx } from '../contesto.ts';
import {
  cachePsa,
  carteDaCertificato,
  contatoreRichieste,
  eliminaUtente,
  ErroreDati,
  leggiProAttivo,
  leggiRegistro,
  repoAbbonamenti,
  repoNonce,
  repoPushProva,
  repoVerifica,
  repoWebhook,
} from '../dati/index.ts';
import type { Router } from '../http.ts';
import { leggiAnteprimaLimitata, segnaParziale, type RispostaAnteprima } from '../servizi/anteprima.ts';
import { fetchEsterno, pushDa, stripeDa } from '../servizi/index.ts';

const BASE = '/api/funzioni';

function cors(env: Env): ConfigCors {
  return { appUrl: valore(env, 'APP_URL') ?? '', sviluppo: false };
}

/**
 * I gestori leggono l'utente da `Authorization: Bearer`: qui l'utente arriva dalla sessione,
 * quindi la richiesta riceve un segnaposto e `autentica` restituisce l'utente già verificato.
 */
async function conUtente(req: Request, c: Ctx): Promise<{ req: Request; autentica: VerificaToken }> {
  const utente = await c.utente();
  const intestazioni = new Headers(req.headers);
  intestazioni.set('Authorization', 'Bearer sessione');
  return { req: new Request(req, { headers: intestazioni }), autentica: async () => utente };
}

/** Errore del livello dati con un codice dei gestori → ErroreApi, che il gestore sa rendere. */
function comeErroreApi(e: unknown): unknown {
  if (e instanceof ErroreDati && e.codice in STATO_HTTP) return new ErroreApi(e.codice as CodiceErrore);
  return e;
}

function repoVerificaApi(db: D1Database): RepoVerifica {
  const base = repoVerifica(db);
  return {
    ...base,
    async salvaVerificato(w) {
      try {
        return await base.salvaVerificato(w);
      } catch (e) {
        throw comeErroreApi(e);
      }
    },
  };
}

export function rotteFunzioni(r: Router<Ctx>): Router<Ctx> {
  return r
    .post(`${BASE}/anteprima`, async ({ req, c }) => {
      const env = c.env;
      const gestore = creaGestoreAnteprima({
        cors: cors(env),
        log: c.log,
        contatore: contatoreRichieste(env.DB),
        sale: valore(env, 'LIMITI_RICHIESTE_SALE'),
        rpc: { solana: valore(env, 'SOLANA_RPC_URL'), polygon: valore(env, 'POLYGON_RPC_URL'), base: valore(env, 'BASE_RPC_URL') },
        fetch: fetchEsterno(c.d),
        leggiRegistro: leggiRegistro(env.DB),
        leggiAnteprima: leggiAnteprimaLimitata,
        ora: c.d.ora,
      });
      const risposta = await gestore(req);
      if (risposta.status !== 200) return risposta;
      const corpo = segnaParziale((await risposta.json()) as RispostaAnteprima);
      return new Response(JSON.stringify(corpo), { status: 200, headers: risposta.headers });
    })
    .post(`${BASE}/certificato`, async ({ req, c }) =>
      creaGestoreCertificato({
        cors: cors(c.env),
        log: c.log,
        contatore: contatoreRichieste(c.env.DB),
        sale: valore(c.env, 'LIMITI_RICHIESTE_SALE'),
        psaToken: valore(c.env, 'PSA_API_TOKEN'),
        fetch: fetchEsterno(c.d),
        carteDaCertificato: carteDaCertificato(c.env.DB),
        cache: cachePsa(c.env.DB),
        ora: c.d.ora,
      })(req),
    )
    .post(`${BASE}/wallet-nonce`, async ({ req, c }) => {
      const s = await conUtente(req, c);
      return creaGestoreWalletNonce({
        cors: cors(c.env),
        log: c.log,
        autentica: s.autentica,
        repo: repoNonce(c.env.DB),
        contatore: contatoreRichieste(c.env.DB),
        appUrl: valore(c.env, 'APP_URL'),
        ora: c.d.ora,
      })(s.req);
    })
    .post(`${BASE}/wallet-verifica`, async ({ req, c }) => {
      const s = await conUtente(req, c);
      return creaGestoreWalletVerifica({ cors: cors(c.env), log: c.log, autentica: s.autentica, repo: repoVerificaApi(c.env.DB), ora: c.d.ora })(s.req);
    })
    .post(`${BASE}/push-prova`, async ({ req, c }) => {
      const s = await conUtente(req, c);
      return creaGestorePushProva({
        cors: cors(c.env),
        log: c.log,
        autentica: s.autentica,
        contatore: contatoreRichieste(c.env.DB),
        push: await pushDa(c.env, c.d, c.log),
        repo: repoPushProva(c.env.DB),
        appUrl: valore(c.env, 'APP_URL'),
      })(s.req);
    })
    .post(`${BASE}/stripe-checkout`, async ({ req, c }) => {
      const s = await conUtente(req, c);
      return creaGestoreStripeCheckout({
        cors: cors(c.env),
        log: c.log,
        autentica: s.autentica,
        proAttivo: () => leggiProAttivo(c.env.DB),
        repo: repoAbbonamenti(c.env.DB),
        stripe: stripeDa(c.env, c.d),
        prezzi: { mese: valore(c.env, 'STRIPE_PRICE_MENSILE'), anno: valore(c.env, 'STRIPE_PRICE_ANNUALE') },
        appUrl: valore(c.env, 'APP_URL'),
      })(s.req);
    })
    .post(`${BASE}/stripe-portale`, async ({ req, c }) => {
      const s = await conUtente(req, c);
      return creaGestoreStripePortale({
        cors: cors(c.env),
        log: c.log,
        autentica: s.autentica,
        repo: repoAbbonamenti(c.env.DB),
        stripe: stripeDa(c.env, c.d),
        appUrl: valore(c.env, 'APP_URL'),
      })(s.req);
    })
    .post(`${BASE}/account-elimina`, async ({ req, c }) => {
      const s = await conUtente(req, c);
      const risposta = await creaGestoreAccountElimina({
        cors: cors(c.env),
        log: c.log,
        autentica: s.autentica,
        repo: repoAbbonamenti(c.env.DB),
        stripe: stripeDa(c.env, c.d),
        eliminaUtente: eliminaUtente(c.env.DB),
      })(s.req);
      // Account eliminato: le sessioni nel database sono sparite a cascata, si cancellano anche i cookie.
      if (risposta.status === 200 && c.auth) {
        const finale = new Response(risposta.body, risposta);
        for (const cookie of await cookieDiUscita(c.auth)) finale.headers.append('Set-Cookie', cookie);
        return finale;
      }
      return risposta;
    })
    .post('/api/stripe-webhook', async ({ req, c }) =>
      creaGestoreStripeWebhook({
        cors: cors(c.env),
        log: c.log,
        segreto: valore(c.env, 'STRIPE_WEBHOOK_SECRET'),
        stripe: stripeDa(c.env, c.d),
        repo: repoWebhook(c.env.DB),
        ora: c.d.ora,
      })(req),
    );
}
