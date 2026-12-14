# Configurazione

Le variabili stanno in `.env` nella radice (mai nel repository); i nomi sono in `.env.example`. Come ottenere ogni valore: [SERVIZI-ESTERNI.md](SERVIZI-ESTERNI.md).

Le variabili che iniziano con `VITE_` finiscono nel codice del browser: solo valori pubblici. Tutte le altre restano sul server.

## App (`.env` in locale, variabili dell'hosting in produzione)

| Variabile | Significato |
| --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | Chiave pubblica delle notifiche push (uguale a `VAPID_PUBLIC_KEY`) |
| `VITE_SITE_URL` | URL pubblico dell'app (`https://holotally.<account>.workers.dev`): link canonici e `sitemap.xml`. Vuota = origine della pagina |
| `BASE_PATH` | Solo al build: sottocartella di pubblicazione. Vuota o assente = radice del dominio, come sul Worker (che serve l'API alla radice) |

L'app non ha variabili per l'API né per l'accesso: le chiama sulla stessa origine (`/api/dati`, `/api/funzioni`, `/api/auth` di Better Auth) con il cookie di sessione httpOnly, senza chiavi nel browser. Se un servizio manca sul Worker (per esempio Resend per i codici d'accesso), l'API risponde `503 servizio_non_configurato` e l'app lo mostra come errore con «Riprova». Senza `VITE_VAPID_PUBLIC_KEY` mancano solo le notifiche push. Il ritorno dall'accesso con Google è un percorso relativo (`/app/...`): l'URI da registrare su Google è quello del Worker (`<APP_URL>/api/auth/callback/google`).

## Indicizzatore (`.env` in locale, segreti di GitHub Actions)

| Variabile | Significato |
| --- | --- |
| `HOLOTALLY_API_URL` | URL del Worker (`https://holotally.<account>.workers.dev`), senza percorso. Solo `https` (o `http://localhost:8787` con `wrangler dev`). Non segreto: in GitHub Actions è una variabile del repository |
| `INDICIZZATORE_TOKEN` | Token dell'API interna `/api/interno/indicizzatore`: lo stesso valore del segreto del Worker. Segreto |
| `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` | Endpoint RPC con la chiave del provider; una chain senza URL viene saltata |

L'indicizzatore non usa più `SUPABASE_URL` né `SUPABASE_SERVICE_ROLE_KEY`: scrive su D1 attraverso il Worker. GitHub Actions usa anche `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` (segreti) e `SUPABASE_PROJECT_REF` (variabile) per pubblicare su Supabase finché la migrazione non è conclusa, e `INDICIZZATORE_ATTIVO` (variabile) per accendere l'indicizzatore: vedi [DEPLOY.md](DEPLOY.md).

## Edge Functions

Segreti del progetto Supabase (Edge Functions → Secrets). `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` sono già forniti da Supabase. In locale: `supabase/functions/.env` (ignorato da git).

| Variabile | Funzioni | Significato |
| --- | --- | --- |
| `APP_URL` | tutte | URL dell'app, sottocartella compresa (`https://nisiix.github.io/HoloTally`): CORS, dominio nel messaggio da firmare, ritorni da Stripe, link nelle email |
| `LIMITI_RICHIESTE_SALE` | anteprima, certificato | Sale segreto per l'hash dell'IP nei limiti delle richieste anonime (`openssl rand -hex 32`) |
| `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` | anteprima | Come per l'indicizzatore |
| `PSA_API_TOKEN` | certificato | Token della PSA Public API |
| `STRIPE_SECRET_KEY` | stripe-checkout, stripe-portale, stripe-webhook, account-elimina | Chiave segreta Stripe |
| `STRIPE_WEBHOOK_SECRET` | stripe-webhook | Verifica della firma dei webhook |
| `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE` | stripe-checkout | ID dei prezzi Pro (`price_…`) |
| `RESEND_API_KEY`, `EMAIL_MITTENTE` | avvisi | Invio delle email di avviso |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | avvisi, push-prova | Notifiche push web |

## Worker Cloudflare (`worker/wrangler.jsonc`)

Variabili non segrete in `vars` di `worker/wrangler.jsonc` (vuote = servizio non configurato); segreti con
`npx wrangler secret put <NOME> --config worker/wrangler.jsonc`, mai nel repository. In locale: `worker/.dev.vars`
(ignorato da git) oppure `--var NOME:valore` su `wrangler dev`. Guida: [worker/README.md](../worker/README.md).

| Nome | Tipo | Significato |
| --- | --- | --- |
| `APP_URL` | variabile | URL pubblico del Worker (`https://holotally.<account>.workers.dev`), noto dopo il primo deploy: origine fidata di Better Auth, dominio nel messaggio da firmare, ritorni da Stripe, link nelle email. Senza, l'accesso risponde `servizio_non_configurato` |
| `EMAIL_MITTENTE` | variabile | Mittente Resend dei codici di accesso e degli avvisi (`HoloTally <avvisi@dominio>`) |
| `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE` | variabile | ID dei prezzi Pro (`price_…`) |
| `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` | variabile | Chiave pubblica e contatto (`mailto:…`) delle notifiche push |
| `BETTER_AUTH_SECRET` | segreto | Firma dei cookie di sessione (`openssl rand -base64 32`). Cambiarlo chiude tutte le sessioni |
| `LIMITI_RICHIESTE_SALE` | segreto | Sale dell'HMAC di IP ed email nei limiti delle richieste (accesso, anteprima, certificato) |
| `INDICIZZATORE_TOKEN` | segreto | Token dell'API interna `/api/interno/indicizzatore` (`openssl rand -hex 32`); lo stesso valore va nei segreti di GitHub Actions |
| `RESEND_API_KEY` | segreto | Invio dei codici di accesso e degli avvisi |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | segreto | Accesso con Google (facoltativo); redirect URI `<APP_URL>/api/auth/callback/google` |
| `VAPID_PRIVATE_KEY` | segreto | Chiave privata delle notifiche push (base64url, formato di web-push) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | segreto | Stripe; webhook su `<APP_URL>/api/stripe-webhook` |
| `PSA_API_TOKEN` | segreto | PSA Public API (certificati) |
| `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` | segreto | RPC per l'anteprima senza accesso (gli URL contengono la chiave del provider) |

Binding: `DB` (D1 `holotally`), `ASSETS` (sito statico `app/dist`). Cron Trigger: avvisi ogni 15 minuti, pulizia dei
nonce alle 03:17 UTC.

## Sviluppo locale con la Supabase CLI

`supabase/config.toml` usa anche `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` per il provider Google locale.

## Configurazione non in variabili

- **Registro degli indirizzi delle piattaforme:** tabella `indirizzi_piattaforma`, caricata dalla migrazione `registro_indirizzi` a partire da `DATI-ONCHAIN.md`. Gli indirizzi scoperti (minter, operatori, claw machine) li aggiunge l'indicizzatore.
- **Piano Pro:** `impostazioni.pro_attivo` (`false` fino alla fine della Fase 2).
- **Pagine delle regole (F3):** tabella `sorgenti_regole`, righe attive solo dopo la verifica dei termini d'uso.
- **Tariffe di ritiro (F4):** tabella `tariffe_ritiro`, da compilare con le tariffe pubblicate dalle piattaforme.
- **Controllo DefiLlama:** soglia e slug in `CONFIG_CONTROLLO` (`indexer/src/lavori/controllo.ts`).
- **Testi dell'interfaccia:** `app/src/i18n/it.json` e `en.json`.
