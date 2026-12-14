# Servizi esterni

Guida alla configurazione di ogni servizio. I passaggi si fanno sul sito del servizio e solo il titolare degli account può farli. Valori reali mai in questo file né nel repository (che è pubblico): vanno in `.env` o `worker/.dev.vars` (locale), nei segreti del Worker Cloudflare o nei segreti e nelle variabili di GitHub Actions. Nomi delle variabili: [CONFIGURAZIONE.md](CONFIGURAZIONE.md). Le interfacce dei servizi cambiano spesso: se un menu ha un altro nome, cerca la voce equivalente.

Copia comoda da consultare, con l'elenco degli interventi manuali da spuntare: [HoloTally: interventi manuali e servizi esterni](https://claude.ai/artifact/7dVEH7sWSaX4RtgmVEz51C). Questo file resta la fonte da aggiornare.

Ordine consigliato: Cloudflare → GitHub Actions → Resend → provider RPC → Google → VAPID → PSA → Stripe (alla fine della Fase 2).

## Cloudflare

1. **A cosa serve:** un solo Worker `holotally` con sito statico, API `/api`, accesso (Better Auth) e database D1. Senza, il sito non è pubblicato.
2. **Account e piano:** [Cloudflare](https://dash.cloudflare.com), piano **Workers Free**: 100.000 richieste al giorno, 10 ms di CPU per richiesta, 50 richieste esterne per invocazione; D1 5 GB. Database D1 `holotally` già creato (id in `worker/wrangler.jsonc`).
3. **Passaggi:**
   1. **Account ID:** dashboard → Workers & Pages → colonna a destra «Account ID» (oppure `npx wrangler whoami`).
   2. **Token API:** My Profile → API Tokens → Create Token → **Create Custom Token** "GitHub Actions HoloTally" con i permessi minimi, tutti a livello di account (Account Resources: solo il tuo account): **Workers Scripts – Edit**, **D1 – Edit**, **Account Settings – Read**. Nessun permesso di zona: serve solo con un dominio proprio. Il token si vede una volta sola.
   3. **Sottodominio workers.dev:** Workers & Pages → panoramica → «Your subdomain» (scelto alla prima apertura, es. `nisiix`). L'URL del sito sarà `https://holotally.<sottodominio>.workers.dev`; non è ancora noto finché il sottodominio non è scelto, e compare anche nel log del primo deploy.
   4. **Segreti del Worker** (dopo `npx wrangler login`, oppure dashboard → `holotally` → Settings → Variables and Secrets → tipo Secret): `npx wrangler secret put <NOME> --config worker/wrangler.jsonc` per `INDICIZZATORE_TOKEN` (`openssl rand -hex 32`; `BETTER_AUTH_SECRET` e `LIMITI_RICHIESTE_SALE` li genera il workflow al deploy se mancano), poi quelli dei servizi qui sotto. Elenco completo: [CONFIGURAZIONE.md](CONFIGURAZIONE.md#worker-cloudflare).
   5. **Dominio proprio (facoltativo):** il dominio va aggiunto a Cloudflare (DNS), poi `holotally` → Settings → Domains & Routes → Custom domain. Dopo, aggiorna `APP_URL`, Google e Stripe.
4. **Chiavi:** token API e Account ID.
5. **Dove inserirle:** GitHub → Settings → Secrets and variables → Actions → Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. La variabile `APP_URL` serve solo con un indirizzo diverso da `https://holotally.nisiix.workers.dev`, già predefinito nel workflow.
6. **Verifica:** Actions → **Cloudflare** termina in verde con il passo «Deploy del Worker» eseguito; `/`, `/guida` e `/app` si aprono; `/app` porta alla pagina di accesso e il codice via email arriva (con Resend configurato).
7. **Problemi comuni:** «Pubblicazione saltata» (manca `CLOUDFLARE_API_TOKEN`); `Authentication error [code: 10000]` (permessi del token insufficienti o account sbagliato); accesso che risponde `servizio_non_configurato` (manca `APP_URL` o `BETTER_AUTH_SECRET`); `wrangler secret put` che chiede di creare il Worker (non è ancora stato pubblicato: rispondi sì o fai prima il deploy).

## Provider RPC (Helius per Solana, Alchemy per Polygon e Base)

1. **A cosa serve:** l'indicizzatore e l'anteprima leggono transazioni ed eventi. Senza, nessun movimento viene letto.
2. **Account e piano:** [Helius](https://www.helius.dev) piano Free (supporta anche `getAsset` per i metadati delle carte Solana); [Alchemy](https://www.alchemy.com) piano Free. Registrazione self-service, nessuna approvazione.
3. **Passaggi:** Helius → Dashboard → copia l'URL RPC mainnet con la chiave. Alchemy → Create new app → reti **Polygon Mainnet** e **Base Mainnet** → copia i due endpoint HTTPS.
4. **Chiavi:** URL degli endpoint con la chiave inclusa.
5. **Dove inserirle:** `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` nei segreti di GitHub Actions (indicizzatore), nei segreti del Worker (anteprima) e in `.env`.
6. **Verifica:** `node indexer/src/main.ts indicizza` con un wallet collegato: il log riporta movimenti letti senza errori.
7. **Problemi comuni:** errori 429 (limite superato, l'indicizzatore rallenta da solo); `eth_getLogs` con intervallo troppo ampio (il client riduce i blocchi da solo).

## GitHub Actions (pubblicazione e indicizzatore)

1. **A cosa serve:** pubblica il Worker a ogni push su `main` (`cloudflare.yml`), esegue i test (`ci.yml`) e l'indicizzatore ogni 5 minuti più i lavori giornalieri, che scrivono su D1 attraverso l'API interna del Worker.
2. **Account e piano:** gratuito; per i repository pubblici i minuti sono illimitati. Con un repository privato i 2.000 minuti gratuiti al mese non bastano per un cron ogni 5 minuti. Ogni chiamata dell'indicizzatore conta tra le 100.000 richieste al giorno del piano Workers Free: stima in [INDICIZZATORE.md](INDICIZZATORE.md#richieste-al-giorno-piano-workers-free-100000).
3. **Passaggi:** repository → Settings → Secrets and variables → Actions.
   - **Secrets:** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (sezione Cloudflare); `INDICIZZATORE_TOKEN` (lo stesso valore del segreto del Worker), `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL`. I vecchi `SUPABASE_*` non servono più: eliminali.
   - **Variables:** `APP_URL` e `HOLOTALLY_API_URL` = URL del Worker (senza barra finale); facoltative `EMAIL_MITTENTE`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE`, `VITE_SITE_URL`; `INDICIZZATORE_ATTIVO` = `true` quando vuoi accendere l'indicizzatore (dopo il primo deploy). Le vecchie `SUPABASE_PROJECT_REF`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` si possono eliminare.
   - Settings → Pages: se era attivo GitHub Pages, disattivalo (il sito ora è sul Worker).
4. **Verifica:** Actions → **Cloudflare** in verde. Actions → **Indicizzatore** → Run workflow (`cambi`): il log termina con `lavoro_completato` e `npx wrangler d1 execute holotally --remote --command "select count(*) from cambi_eur" --config worker/wrangler.jsonc` restituisce un numero maggiore di zero.
5. **Problemi comuni:** l'indicizzatore non parte (variabile `INDICIZZATORE_ATTIVO` assente); `Variabili d'ambiente mancanti: HOLOTALLY_API_URL` (variabile creata tra i Secrets invece che tra le Variables); `HTTP 403 non_autenticato … controlla INDICIZZATORE_TOKEN` (token diverso da quello del Worker); `HTTP 503 servizio_non_configurato` (token non impostato sul Worker); `HTTP 404` (URL sbagliato o Worker non aggiornato); GitHub sospende i cron dei repository senza attività per 60 giorni (basta un commit o riattivarli da Actions).

## Google (accesso con Google)

1. **A cosa serve:** pulsante "Accedi con Google". Senza, resta l'accesso con email.
2. **Account:** [Google Cloud Console](https://console.cloud.google.com), gratuito.
3. **Passaggi:**
   1. Crea un progetto "HoloTally", poi Google Auth Platform → Branding: nome app, email di supporto, dominio, link a privacy e termini; Audience: External; Data access: solo `email`, `profile`, `openid`.
   2. Clients → Create client → Web application. Authorized JavaScript origins: `<APP_URL>` (es. `https://holotally.<sottodominio>.workers.dev`) e `http://localhost:8787`. Authorized redirect URIs: `<APP_URL>/api/auth/callback/google` e `http://localhost:8787/api/auth/callback/google`.
   3. Pubblica l'app (Audience → Publish) quando sei pronto per il pubblico.
4. **Chiavi:** Client ID e Client Secret.
5. **Dove inserirle:** segreti del Worker `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (in locale `worker/.dev.vars`).
6. **Verifica:** accesso con un account Google di prova.
7. **Problemi comuni:** `redirect_uri_mismatch` (URI diverso da `<APP_URL>/api/auth/callback/google`, per esempio dopo il passaggio a un dominio proprio).

## Resend (email degli avvisi e codici di accesso)

1. **A cosa serve:** il Worker invia con l'API di Resend i codici di accesso (Better Auth) e le email di avviso sui limiti. Senza, l'accesso con email risponde `servizio_non_configurato`.
2. **Account e piano:** [Resend](https://resend.com), piano Free (3.000 email al mese, 100 al giorno).
3. **Passaggi:** Domains → Add domain (es. `holotally.app`, regione EU) → aggiungi nel DNS i record SPF, DKIM e il record DMARC indicati → Verify. API Keys → Create API key con permesso "Sending access". Niente SMTP: il Worker usa l'API HTTP.
4. **Dove inserirle:** `RESEND_API_KEY` nei segreti del Worker; `EMAIL_MITTENTE` (es. `HoloTally <avvisi@holotally.app>`) come variabile di GitHub Actions.
5. **Verifica:** un codice di accesso arriva in pochi secondi e non in spam; Impostazioni → consenso email → un limite superato genera l'email.
6. **Problemi comuni:** dominio non verificato (DNS non propagato); email in spam (manca DMARC).

## Notifiche push web (VAPID)

1. **A cosa serve:** avvisi sui limiti nel browser e nella PWA.
2. **Account:** nessuno.
3. **Passaggi:** in un terminale `npx --yes web-push generate-vapid-keys`.
4. **Dove inserirle:** `VAPID_PRIVATE_KEY` nei segreti del Worker; `VAPID_PUBLIC_KEY` e `VAPID_SUBJECT` (`mailto:` + tua email) come variabili di GitHub Actions (la build dell'app usa la stessa chiave pubblica).
5. **Verifica:** Impostazioni → attiva le notifiche push → "Invia una notifica di prova".
6. **Problemi comuni:** su iOS le notifiche arrivano solo se la PWA è aggiunta alla schermata Home.

## PSA Public API

1. **A cosa serve:** ricerca per certificato e dettagli delle carte graduate PSA. Senza, la ricerca mostra solo le carte già nel database.
2. **Account e piano:** account gratuito su psacard.com, poi la pagina Public API. Piano gratuito: 100 chiamate al giorno (le risposte vanno in cache in `cache_psa`).
3. **Passaggi:** accedi, genera il token di accesso dalla pagina dell'API. Leggi i termini d'uso per un prodotto commerciale.
4. **Dove inserirla:** `PSA_API_TOKEN` nei segreti del Worker.
5. **Verifica:** `/certificato` con un numero noto mostra carta e voto.

## Stripe (piano Pro, alla fine della Fase 2)

1. **A cosa serve:** abbonamento Pro. Finché `impostazioni.pro_attivo` è `false` tutto è Free e i pulsanti di pagamento non compaiono.
2. **Account:** [Stripe](https://dashboard.stripe.com), conto italiano. Serve definire prima il regime fiscale di chi vende.
3. **Passaggi:**
   1. Product catalog → prodotto "HoloTally Pro" con due prezzi ricorrenti: 2,99 € al mese e 24,99 € all'anno. La prova di 14 giorni la imposta l'app.
   2. Settings → Billing → Customer portal: attiva disdetta e cambio piano.
   3. Developers → Webhooks → Add endpoint `<APP_URL>/api/stripe-webhook` con gli eventi `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
   4. Settings → Tax: imposta le tasse secondo il tuo regime.
4. **Chiavi:** chiave segreta (o una restricted key con accesso a Customers, Checkout Sessions, Subscriptions, Billing Portal), segreto del webhook, ID dei due prezzi (`price_…`).
5. **Dove inserirle:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` nei segreti del Worker; `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE` come variabili di GitHub Actions.
6. **Attivazione:** `npx wrangler d1 execute holotally --remote --config worker/wrangler.jsonc --command "update impostazioni set valore = 'true' where chiave = 'pro_attivo'"`
7. **Verifica:** in modalità test, un pagamento con la carta `4242 4242 4242 4242` attiva il Pro in Impostazioni.
8. **Ambienti:** chiavi di test in sviluppo, live solo in produzione.

## Servizi senza configurazione

- **Frankfurter** (`api.frankfurter.dev`): cambio euro/dollaro della BCE, senza chiave. Lavoro `cambi`.
- **DefiLlama** (`api.llama.fi`): totali giornalieri per il controllo incrociato, senza chiave. Lavoro `controllo`.
- **Dune** (facoltativo): non usato dal codice attuale; da configurare solo se servirà per recuperare lo storico.
