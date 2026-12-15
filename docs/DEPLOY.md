# Pubblicazione

Tutto gira su Cloudflare, piano Workers gratuito: un solo Worker `holotally` serve il sito statico (`app/dist`) e
l'API `/api`, con il database D1 `holotally`. L'indicizzatore resta su GitHub Actions e scrive attraverso
`/api/interno/indicizzatore`. Indirizzo: https://holotally.nisiix.workers.dev (predefinito di `APP_URL` nel workflow). In generale `https://holotally.<sottodominio>.workers.dev`, dove `<sottodominio>` è
quello dell'account Cloudflare (si legge in Workers & Pages → panoramica, o nel log del primo deploy).

## Workflow `.github/workflows/cloudflare.yml`

A ogni push su `main` (o a mano: Actions → Cloudflare → Run workflow):

1. `npm ci`, intera suite (`npm test`), build dell'app alla radice (senza `BASE_PATH`) con `VITE_SITE_URL` e
   `VITE_VAPID_PUBLIC_KEY` dalle variabili del repository;
2. `npx wrangler d1 migrations apply holotally --remote --config worker/wrangler.jsonc` (solo le migrazioni nuove);
3. `npx wrangler deploy --config worker/wrangler.jsonc` con `--var NOME:valore` per ogni variabile non segreta
   compilata su GitHub (`APP_URL`, `EMAIL_MITTENTE`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `STRIPE_PRICE_MENSILE`,
   `STRIPE_PRICE_ANNUALE`). `worker/wrangler.jsonc` resta con valori vuoti, perché il repository è pubblico.

Senza il segreto `CLOUDFLARE_API_TOKEN` i passi 2 e 3 vengono saltati con l'avviso «Pubblicazione saltata» e il
lavoro resta verde. Il workflow `ci.yml` esegue test, tipi e build anche sulle pull request.

## Prima pubblicazione

1. **Cloudflare:** token API e Account ID ([SERVIZI-ESTERNI.md](SERVIZI-ESTERNI.md#cloudflare)). Il database D1
   `holotally` esiste già (id in `worker/wrangler.jsonc`).
2. **GitHub** → Settings → Secrets and variables → Actions: segreti `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`.
3. **Segreti del Worker**: `BETTER_AUTH_SECRET` e `LIMITI_RICHIESTE_SALE` li genera il workflow se mancano (passo «Segreti interni del Worker», mai sostituiti). Gli altri a mano (almeno `INDICIZZATORE_TOKEN`, poi
   `RESEND_API_KEY` e gli altri di [CONFIGURAZIONE.md](CONFIGURAZIONE.md#worker-cloudflare)):

   ```bash
   npx wrangler login
   npx wrangler secret put BETTER_AUTH_SECRET --config worker/wrangler.jsonc   # incolla il valore quando richiesto
   ```

   In alternativa: dashboard → Workers & Pages → `holotally` → Settings → Variables and Secrets → Add → tipo
   **Secret**. Prima del primo deploy il Worker non esiste: `wrangler secret put` lo crea, oppure si fa prima il deploy.
4. Push su `main` (o Run workflow). Alla fine il log di `wrangler deploy` mostra l'URL `https://holotally.<sottodominio>.workers.dev`.
5. Variabile `APP_URL` = quell'URL (senza barra finale) e, se servono, `EMAIL_MITTENTE`, `VAPID_PUBLIC_KEY`,
   `VAPID_SUBJECT`; poi Run workflow di nuovo. Senza `APP_URL` l'accesso risponde `servizio_non_configurato`.
6. Fuori da Cloudflare: redirect URI di Google `<APP_URL>/api/auth/callback/google`; webhook Stripe
   `<APP_URL>/api/stripe-webhook`.
7. **Indicizzatore:** variabile `HOLOTALLY_API_URL` = `APP_URL`, segreti `INDICIZZATORE_TOKEN` (uguale a quello del
   Worker) e `*_RPC_URL`, infine variabile `INDICIZZATORE_ATTIVO` = `true`.

## Database D1

Lo schema è in `worker/migrations/` (SQLite, numerate `0001_…`); unica fonte dello schema. Nuova migrazione:
`npx wrangler d1 migrations create holotally <nome> --config worker/wrangler.jsonc`, test in `worker/test/schema.test.ts`
(D1 simulato con `node:sqlite`), `npm test`, push: il workflow la applica prima del deploy. Le migrazioni non si
annullano da sole: una correzione è una migrazione nuova. Consultazione:
`npx wrangler d1 execute holotally --remote --command "select count(*) from movimenti" --config worker/wrangler.jsonc`.
Copia di sicurezza: D1 Time Travel (`npx wrangler d1 time-travel info holotally`, ripristino fino a 30 giorni prima).
Account di test del manutentore (interruttore "Pro di prova"): si segnano solo con un comando su D1, descritto in
[CONFIGURAZIONE.md](CONFIGURAZIONE.md#account-di-test-pro-di-prova).

## Cron Trigger

Definiti in `worker/wrangler.jsonc` e pubblicati con il deploy: avvisi dei limiti ogni 15 minuti (`*/15 * * * *`),
avvisi di carte e pack seguiti ogni 15 minuti sfasati di 7 (`7,22,37,52 * * * *`), pulizia dei nonce alle 03:17 UTC.
Il piano gratuito concede 5 Cron Trigger per account: ne restano 2. Si vedono in dashboard → `holotally` → Settings → Trigger events.

## Indicizzatore

Workflow **Indicizzatore** (`.github/workflows/indicizzatore.yml`): `indicizza` ogni 5 minuti, `cambi`, `controllo`,
`carte`, `regole` una volta al giorno. Spento finché `INDICIZZATORE_ATTIVO` non vale `true`. Avvio a mano: Actions →
Indicizzatore → Run workflow. Richieste al Worker: [INDICIZZATORE.md](INDICIZZATORE.md#richieste-al-giorno-piano-workers-free-100000).

## Ritorno a una versione precedente

```bash
npx wrangler deployments list --config worker/wrangler.jsonc   # versioni pubblicate
npx wrangler rollback --config worker/wrangler.jsonc            # torna alla precedente (o: rollback <id-versione>)
```

Oppure dashboard → `holotally` → Deployments → Rollback. Il rollback riguarda codice e file statici, non il database
né i segreti: se la versione nuova ha applicato una migrazione, la versione precedente deve funzionare con lo schema
nuovo (le migrazioni aggiungono, non tolgono). Il push successivo su `main` ripubblica.

## Dominio proprio (facoltativo)

Dashboard → `holotally` → Settings → Domains & Routes → Add → Custom domain (il dominio deve essere su Cloudflare).
Poi aggiornare `APP_URL` (e `HOLOTALLY_API_URL`), le origini e il redirect URI di Google e il webhook Stripe.

## App mobile (dopo la PWA)

`npm run build`, poi in `app/`: `npx cap add android` / `npx cap add ios`, `npx cap sync`. Le cartelle native sono
ignorate da git finché non si decide di pubblicare sugli store (servono account Google Play e Apple Developer e la
verifica su Sign in with Apple).

## Prima del lancio pubblico

1. Fase 0 completata: registro con `verificato = true`, fixture reali al posto di quelle sintetiche.
2. Parere legale ricevuto; privacy e termini revisionati.
3. Controllo dei limiti del piano Workers Free (richieste al giorno, CPU) nella dashboard; Workers Paid (5 $/mese) se
   servono.
