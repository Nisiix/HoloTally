# Configurazione

Valori reali mai nel repository (che è pubblico). Come ottenere ogni valore: [SERVIZI-ESTERNI.md](SERVIZI-ESTERNI.md).
Pubblicazione: [DEPLOY.md](DEPLOY.md).

| Dove | Cosa |
| --- | --- |
| `.env` nella radice (locale, ignorato da git; nomi in `.env.example`) | App e indicizzatore |
| `worker/.dev.vars` (locale, ignorato da git) | Worker con `wrangler dev` |
| Cloudflare → Worker `holotally` → Settings → Variables and Secrets (o `wrangler secret put`) | Segreti del Worker |
| GitHub → Settings → Secrets and variables → Actions | Credenziali di Cloudflare, variabili non segrete del Worker e dell'app, indicizzatore |

Le variabili che iniziano con `VITE_` finiscono nel codice del browser: solo valori pubblici.

## App (build)

| Variabile | Significato |
| --- | --- |
| `VITE_SITE_URL` | URL pubblico (`https://holotally.<sottodominio>.workers.dev` o il dominio proprio): link canonici e `sitemap.xml`. Vuota = origine della pagina. Su Actions, se manca, si usa `APP_URL` |
| `VITE_VAPID_PUBLIC_KEY` | Chiave pubblica delle notifiche push (uguale a `VAPID_PUBLIC_KEY`). Su Actions, se manca, si usa `VAPID_PUBLIC_KEY` |
| `BASE_PATH` | Facoltativa, solo al build: sottocartella di pubblicazione. Vuota sul Worker, che serve app e API alla radice |

L'app non ha variabili per l'API né per l'accesso: chiama `/api/dati`, `/api/funzioni` e `/api/auth` sulla stessa
origine con il cookie di sessione httpOnly. Se un servizio manca sul Worker (per esempio Resend per i codici di
accesso) l'API risponde `503 servizio_non_configurato` e l'app lo mostra come errore con «Riprova».

## Worker Cloudflare

`vars` di `worker/wrangler.jsonc` restano **vuote** nel repository (vuoto = servizio non configurato): il workflow
`cloudflare.yml` le compila con `wrangler deploy --var NOME:valore` dalle variabili di GitHub con lo stesso nome. I
segreti stanno solo su Cloudflare: `npx wrangler secret put <NOME> --config worker/wrangler.jsonc` oppure la dashboard.

| Nome | Tipo | Significato |
| --- | --- | --- |
| `APP_URL` | variabile | URL pubblico del Worker (`https://holotally.<sottodominio>.workers.dev`), noto dopo il primo deploy: origine fidata di Better Auth, dominio nel messaggio da firmare, ritorni da Stripe, link nelle email. Senza, l'accesso risponde `servizio_non_configurato` |
| `EMAIL_MITTENTE` | variabile | Mittente Resend dei codici di accesso e degli avvisi (`HoloTally <avvisi@dominio>`) |
| `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE` | variabile | ID dei prezzi Pro (`price_…`) |
| `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` | variabile | Chiave pubblica e contatto (`mailto:…`) delle notifiche push |
| `BETTER_AUTH_SECRET` | segreto | Firma dei cookie di sessione (`openssl rand -base64 32`). Cambiarlo chiude tutte le sessioni |
| `LIMITI_RICHIESTE_SALE` | segreto | Sale dell'HMAC di IP ed email nei limiti delle richieste (`openssl rand -hex 32`) |
| `INDICIZZATORE_TOKEN` | segreto | Token dell'API interna `/api/interno/indicizzatore` (`openssl rand -hex 32`); lo stesso valore nei segreti di GitHub Actions |
| `RESEND_API_KEY` | segreto | Invio dei codici di accesso e degli avvisi |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | segreto | Accesso con Google (facoltativo); redirect URI `<APP_URL>/api/auth/callback/google` |
| `VAPID_PRIVATE_KEY` | segreto | Chiave privata delle notifiche push (base64url, formato di web-push) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | segreto | Stripe; webhook su `<APP_URL>/api/stripe-webhook` |
| `PSA_API_TOKEN` | segreto | PSA Public API (certificati) |
| `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` | segreto | RPC per l'anteprima senza accesso (gli URL contengono la chiave del provider) |

Binding: `DB` (D1 `holotally`), `ASSETS` (sito statico `app/dist`). Cron Trigger: avvisi dei limiti ogni 15 minuti, avvisi di
carte e pack seguiti ogni 15 minuti sfasati di 7 (`7,22,37,52 * * * *`), pulizia dei nonce alle 03:17 UTC. In locale gli stessi nomi vanno in `worker/.dev.vars` ([worker/README.md](../worker/README.md)).

## GitHub Actions

| Nome | Tipo | Workflow | Significato |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | segreto | Cloudflare | Token API di Cloudflare (Workers Scripts Edit, D1 Edit, Account Settings Read). Senza, il workflow esegue test e build e salta il deploy |
| `CLOUDFLARE_ACCOUNT_ID` | segreto o variabile | Cloudflare | ID dell'account Cloudflare |
| `APP_URL`, `EMAIL_MITTENTE`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE` | variabile | Cloudflare | Passate al Worker con `--var`; quelle vuote restano vuote |
| `VITE_SITE_URL`, `VITE_VAPID_PUBLIC_KEY` | variabile | Cloudflare | Build dell'app (facoltative: ripiego su `APP_URL` e `VAPID_PUBLIC_KEY`) |
| `INDICIZZATORE_ATTIVO` | variabile | Indicizzatore | `true` accende i lavori schedulati |
| `HOLOTALLY_API_URL` | variabile | Indicizzatore | URL del Worker, senza barra finale |
| `INDICIZZATORE_TOKEN` | segreto | Indicizzatore | Uguale al segreto del Worker |
| `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` | segreto | Indicizzatore | Endpoint RPC con la chiave del provider |

## Indicizzatore (`.env` in locale)

| Variabile | Significato |
| --- | --- |
| `HOLOTALLY_API_URL` | URL del Worker, senza percorso. Solo `https` (o `http://localhost:8787` con `wrangler dev`) |
| `INDICIZZATORE_TOKEN` | Token dell'API interna, uguale al segreto del Worker |
| `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` | Endpoint RPC; una chain senza URL viene saltata con un avviso |

## Configurazione non in variabili

- **Registro degli indirizzi delle piattaforme:** tabella `indirizzi_piattaforma` di D1, caricata dalle migrazioni in
  `worker/migrations` a partire da `DATI-ONCHAIN.md`. Gli indirizzi scoperti (minter, operatori, claw machine) li
  aggiunge l'indicizzatore.
- **Piano Pro:** `impostazioni.pro_attivo` (`false` fino alla fine della Fase 2).
- **Pagine delle regole (F3):** tabella `sorgenti_regole`, righe attive solo dopo la verifica dei termini d'uso.
- **Tariffe di ritiro (F4):** tabella `tariffe_ritiro`, da compilare con le tariffe pubblicate dalle piattaforme.
- **Controllo DefiLlama:** soglia e slug in `CONFIG_CONTROLLO` (`indexer/src/lavori/controllo.ts`).
- **Testi dell'interfaccia:** `app/src/i18n/it.json` e `en.json`.
