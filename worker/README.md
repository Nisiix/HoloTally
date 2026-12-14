# Worker Cloudflare `holotally`

Un solo Worker (piano gratuito) serve il sito statico `app/dist` e l'API sotto `/api` sullo stesso dominio.
Rotte, accesso e API interna dell'indicizzatore: [docs/API.md](../docs/API.md). Variabili e segreti:
[docs/CONFIGURAZIONE.md](../docs/CONFIGURAZIONE.md).

| Cartella | Contenuto |
| --- | --- |
| `migrations/` | Schema D1 (SQLite), trigger, dati iniziali, tabelle di Better Auth |
| `src/dati/` | Livello dati: ogni funzione riceve l'utente e filtra per lui (al posto della RLS); operazioni dell'indicizzatore |
| `src/auth/` | Better Auth: codice via email (OTP), Google, cookie `holotally` |
| `src/rotte/` | `/api/auth`, `/api/dati`, `/api/funzioni` (gestori di `supabase/functions` riusati), `/api/interno/indicizzatore` |
| `src/servizi/` | Push web (Web Crypto), anteprima limitata, avvisi a lotti, servizi esterni |
| `src/http.ts` | Router, errori `{ errore: { codice } }`, intestazioni di sicurezza |
| `test/` | Vitest con D1 su `node:sqlite` (`test/d1.ts`) e fetch finta: nessuna rete |

## Comandi (dalla radice del repository)

```bash
npx vitest run --project worker                 # test
npx tsc -p worker/tsconfig.json                 # tipi
npm run build                                   # app/dist, serve a wrangler per gli asset
npx wrangler deploy --dry-run --config worker/wrangler.jsonc --outdir /tmp/worker-build   # bundle senza pubblicare
```

## Sviluppo locale

```bash
npm run build
npx wrangler d1 migrations apply holotally --local --config worker/wrangler.jsonc
cat > worker/.dev.vars <<'EOF'
APP_URL=http://localhost:8787
BETTER_AUTH_SECRET=una-stringa-lunga-a-caso
LIMITI_RICHIESTE_SALE=un-altro-valore
INDICIZZATORE_TOKEN=token-locale
EOF
npx wrangler dev --config worker/wrangler.jsonc   # http://localhost:8787
```

`worker/.dev.vars` è ignorato da git. Senza `RESEND_API_KEY` ed `EMAIL_MITTENTE` l'invio del codice risponde
`servizio_non_configurato`; le altre variabili si aggiungono allo stesso file quando servono.

## Pubblicazione

1. `npx wrangler login` (una volta).
2. Database (esiste già, id in `wrangler.jsonc`): `npx wrangler d1 migrations apply holotally --remote --config worker/wrangler.jsonc`.
3. Segreti, uno per volta: `npx wrangler secret put BETTER_AUTH_SECRET --config worker/wrangler.jsonc` (elenco in
   `wrangler.jsonc` e in CONFIGURAZIONE).
4. `npm run build && npx wrangler deploy --config worker/wrangler.jsonc`. Al primo deploy si conosce l'URL
   `https://holotally.<account>.workers.dev`: scriverlo in `vars.APP_URL` e ripetere il deploy (oppure
   `--var APP_URL:<url>`).
5. Fuori da Cloudflare: redirect URI di Google `<APP_URL>/api/auth/callback/google`; webhook Stripe
   `<APP_URL>/api/stripe-webhook`; `INDICIZZATORE_TOKEN` e l'URL del Worker nei segreti di GitHub Actions.

## Limiti del piano gratuito

10 ms di CPU e 50 richieste esterne per invocazione, 100 parametri per istruzione D1, bundle massimo 3 MB compresso.
Per questo: niente password (solo codici monouso), anteprima limitata alle transazioni recenti, avvisi a lotti di 20,
scritture dell'indicizzatore come un solo parametro JSON letto con `json_each`.
