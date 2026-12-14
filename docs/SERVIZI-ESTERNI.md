# Servizi esterni

Guida alla configurazione di ogni servizio. I passaggi si fanno sul sito del servizio e solo il titolare degli account può farli. Valori reali mai in questo file né nel repository (che è pubblico): vanno in `.env` (locale), nei segreti delle Edge Functions, nei segreti di GitHub Actions o nelle variabili dell'hosting. Nomi delle variabili: [CONFIGURAZIONE.md](CONFIGURAZIONE.md). Le interfacce dei servizi cambiano spesso: se un menu ha un altro nome, cerca la voce equivalente.

Copia comoda da consultare, con l'elenco degli interventi manuali da spuntare: [HoloTally: interventi manuali e servizi esterni](https://claude.ai/artifact/7dVEH7sWSaX4RtgmVEz51C). Questo file resta la fonte da aggiornare.

Ordine consigliato: Supabase → provider RPC → GitHub Actions → hosting → Google → Resend → VAPID → PSA → Stripe (alla fine della Fase 2).

## Supabase

1. **A cosa serve:** database, accesso con email e Google, sicurezza a livello di riga, Edge Functions. Senza, l'app mostra solo landing, Guida e pagine legali.
2. **Account e piano:** progetto **HoloTally** già creato il 14/12/2026 nell'organizzazione Nisiix, piano gratuito, regione `eu-central-1` (Francoforte), riferimento `mbkumhnrkfhezxmpydfu`, URL `https://mbkumhnrkfhezxmpydfu.supabase.co`. Schema, sicurezza e registro indirizzi sono già applicati. I progetti gratuiti si sospendono dopo 7 giorni senza attività: per la produzione valuta il piano Pro (25 $/mese).
3. **Passaggi:**
   1. Project Settings → Database → **Reset database password**: scegli una password e conservala (serve a GitHub Actions come `SUPABASE_DB_PASSWORD`).
   2. Authentication → Sign In / Providers → **Email**: attivo, "Confirm email" attivo, lunghezza OTP 6.
   3. Authentication → Emails → Templates → **Magic Link** e **Confirm signup**: il testo deve contenere `{{ .Token }}` (l'app chiede il codice a 6 cifre, non il link). Esempio: "Il tuo codice HoloTally è {{ .Token }}. Scade tra un'ora."
   4. Authentication → URL Configuration: **Site URL** = indirizzo dell'app (oggi `https://nisiix.github.io/HoloTally`; con un dominio proprio `https://holotally.app`); **Redirect URLs**: `https://nisiix.github.io/HoloTally/app**` (o `https://holotally.app/app**`) e `http://localhost:5173/app**`.
   5. Authentication → SMTP Settings: collega Resend (sezione sotto), altrimenti Supabase invia poche email all'ora.
   6. Account (in alto a destra) → Access Tokens → **Generate new token** "GitHub Actions HoloTally": serve come `SUPABASE_ACCESS_TOKEN` per pubblicare le Edge Functions.
   7. Edge Functions → Secrets: aggiungi i segreti delle funzioni (tabella in [CONFIGURAZIONE.md](CONFIGURAZIONE.md#edge-functions)). `SUPABASE_URL` e le chiavi Supabase ci sono già.
4. **Chiavi:** URL e chiave pubblicabile (`sb_publishable_…`, pubblica per natura) da Project Settings → API Keys; chiave `service_role` (segreta, accesso completo) dalla stessa pagina.
5. **Dove inserirle:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` nell'hosting e in `.env`; `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` nei segreti di GitHub Actions e in `.env`.
6. **Verifica:** dopo il deploy, accedi con un'email di prova: arriva un codice a 6 cifre e si entra in `/app`.
7. **Problemi comuni:** arriva un link invece del codice (modello email senza `{{ .Token }}`); errore di redirect (URL non tra i Redirect URLs); codice non arriva (SMTP non configurato o spam).
8. **Ambienti:** per lo sviluppo si può creare un secondo progetto o usare `supabase start` in locale (Docker).

## Provider RPC (Helius per Solana, Alchemy per Polygon e Base)

1. **A cosa serve:** l'indicizzatore e l'anteprima leggono transazioni ed eventi. Senza, nessun movimento viene letto.
2. **Account e piano:** [Helius](https://www.helius.dev) piano Free (supporta anche `getAsset` per i metadati delle carte Solana); [Alchemy](https://www.alchemy.com) piano Free. Registrazione self-service, nessuna approvazione.
3. **Passaggi:** Helius → Dashboard → copia l'URL RPC mainnet con la chiave. Alchemy → Create new app → reti **Polygon Mainnet** e **Base Mainnet** → copia i due endpoint HTTPS.
4. **Chiavi:** URL degli endpoint con la chiave inclusa.
5. **Dove inserirle:** `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL` nei segreti di GitHub Actions, nei segreti delle Edge Functions (per l'anteprima) e in `.env`.
6. **Verifica:** `node indexer/src/main.ts indicizza` con un wallet collegato: il log riporta movimenti letti senza errori.
7. **Problemi comuni:** errori 429 (limite superato, l'indicizzatore rallenta da solo); `eth_getLogs` con intervallo troppo ampio (il client riduce i blocchi da solo).

## GitHub Actions (indicizzatore e pubblicazione)

1. **A cosa serve:** esegue l'indicizzatore ogni 5 minuti e i lavori giornalieri, che scrivono su D1 attraverso l'API interna del Worker; pubblica migrazioni ed Edge Functions; esegue i test a ogni push.
2. **Account e piano:** gratuito; per i repository pubblici i minuti sono illimitati. Con un repository privato i 2.000 minuti gratuiti al mese non bastano per un cron ogni 5 minuti. Ogni chiamata dell'indicizzatore conta tra le 100.000 richieste al giorno del piano Workers Free: stima in [INDICIZZATORE.md](INDICIZZATORE.md#richieste-al-giorno-piano-workers-free-100000).
3. **Passaggi:** repository → Settings → Secrets and variables → Actions.
   - **Secrets:** `INDICIZZATORE_TOKEN` (lo stesso valore impostato sul Worker con `npx wrangler secret put INDICIZZATORE_TOKEN`), `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` non servono più all'indicizzatore: eliminali quando nessun altro workflow li usa.
   - **Variables:** `HOLOTALLY_API_URL` = URL del Worker (`https://holotally.<account>.workers.dev`, senza barra finale; non è segreto); `SUPABASE_PROJECT_REF` = `mbkumhnrkfhezxmpydfu`; `INDICIZZATORE_ATTIVO` = `true` quando vuoi accendere l'indicizzatore (dopo il deploy del Worker e le sue migrazioni D1).
4. **Verifica:** Actions → **Supabase** → Run workflow (`tutto`): le funzioni compaiono in Supabase → Edge Functions. Actions → **Indicizzatore** → Run workflow (`cambi`): il log termina con `lavoro_completato` e `npx wrangler d1 execute holotally --remote --command "select count(*) from cambi_eur"` restituisce un numero maggiore di zero.
5. **Problemi comuni:** l'indicizzatore non parte (variabile `INDICIZZATORE_ATTIVO` assente); `Variabili d'ambiente mancanti: HOLOTALLY_API_URL` (variabile creata tra i Secrets invece che tra le Variables); `HTTP 403 non_autenticato … controlla INDICIZZATORE_TOKEN` (token diverso da quello del Worker); `HTTP 503 servizio_non_configurato` (token non impostato sul Worker); `HTTP 404` (URL sbagliato o Worker non aggiornato); GitHub sospende i cron dei repository senza attività per 60 giorni (basta un commit o riattivarli da Actions).

## Hosting dell'app (GitHub Pages)

1. **A cosa serve:** pubblica il sito, la PWA e le pagine pre-generate su https://nisiix.github.io/HoloTally/.
2. **Account e piano:** quello di GitHub, gratuito per i repository pubblici.
3. **Passaggi:** repository → Settings → Pages → Build and deployment → Source: **GitHub Actions**. Facoltativo: Settings → Secrets and variables → Actions → Variables, `VITE_VAPID_PUBLIC_KEY` (quando crei le chiavi VAPID) e, se cambi progetto Supabase, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. **Verifica:** Actions → **GitHub Pages** termina in verde; https://nisiix.github.io/HoloTally/ e https://nisiix.github.io/HoloTally/guida si aprono; https://nisiix.github.io/HoloTally/app porta alla pagina di accesso.
5. **Problemi comuni:** pagina 404 di GitHub (Source non impostata su GitHub Actions o workflow non ancora concluso); pagina bianca (build fatta senza `BASE_PATH=/HoloTally/`); accesso con email che riporta alla pagina sbagliata (Site URL di Supabase Auth non aggiornato, vedi Supabase).

## Hosting alternativo con dominio proprio (Cloudflare Pages)

1. **A cosa serve:** come sopra, con un dominio proprio e gli header di sicurezza di `app/public/_headers` (che GitHub Pages ignora).
2. **Account e piano:** [Cloudflare](https://dash.cloudflare.com) piano Free (banda illimitata). Alternativa equivalente: Netlify (stessi file `_redirects` e `_headers`).
3. **Passaggi:** Workers & Pages → Create → Pages → Connect to Git → repository HoloTally, branch `main`. Build command `npm run build`, build output `app/dist`, root directory vuota. Variabili d'ambiente: `NODE_VERSION` = `22`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_SITE_URL` (es. `https://holotally.app`). Poi Custom domains → aggiungi il dominio.
4. **Verifica:** `/`, `/guida` e `/app` rispondono; dopo l'accesso `/app/wallet` si apre senza errori.
5. **Problemi comuni:** pagina bianca su `/app/...` (manca `_redirects` nella build); font bloccati (la CSP in `app/public/_headers` va aggiornata se cambi provider di font).

## Cloudflare Workers e D1 (nuova versione, in migrazione)

1. **A cosa serve:** un solo Worker `holotally` con sito statico, API `/api`, accesso (Better Auth) e database D1. Sostituirà Supabase e GitHub Pages.
2. **Account e piano:** [Cloudflare](https://dash.cloudflare.com), piano Workers Free (100.000 richieste al giorno, 10 ms di CPU per richiesta, 50 richieste esterne per invocazione; D1 5 GB). Database D1 `holotally` già creato (id in `worker/wrangler.jsonc`).
3. **Passaggi:** `npx wrangler login`, migrazioni con `wrangler d1 migrations apply --remote`, segreti con `wrangler secret put`, `wrangler deploy`: dettagli in [worker/README.md](../worker/README.md). Dopo il primo deploy compila `APP_URL` con l'URL `https://holotally.<account>.workers.dev`.
4. **Valori da copiare:** URL del Worker → `APP_URL` (in `wrangler.jsonc`); genera `BETTER_AUTH_SECRET`, `LIMITI_RICHIESTE_SALE` e `INDICIZZATORE_TOKEN` (`openssl rand -hex 32`); lo stesso `INDICIZZATORE_TOKEN` e l'URL del Worker vanno nei segreti di GitHub Actions dell'indicizzatore.
5. **Altri servizi da aggiornare al passaggio:** Google → URI di reindirizzamento `<APP_URL>/api/auth/callback/google`; Stripe → endpoint del webhook `<APP_URL>/api/stripe-webhook` (nuovo segreto `whsec_…`); Resend → stesso mittente, ora usato anche per i codici di accesso.

## Google (accesso con Google)

1. **A cosa serve:** pulsante "Accedi con Google". Senza, resta l'accesso con email.
2. **Account:** [Google Cloud Console](https://console.cloud.google.com), gratuito.
3. **Passaggi:**
   1. Crea un progetto "HoloTally", poi Google Auth Platform → Branding: nome app, email di supporto, dominio, link a privacy e termini; Audience: External; Data access: solo `email`, `profile`, `openid`.
   2. Clients → Create client → Web application. Authorized JavaScript origins: `https://nisiix.github.io` (o il dominio proprio) e `http://localhost:5173`. Authorized redirect URIs: `https://mbkumhnrkfhezxmpydfu.supabase.co/auth/v1/callback`.
   3. Pubblica l'app (Audience → Publish) quando sei pronto per il pubblico.
4. **Chiavi:** Client ID e Client Secret.
5. **Dove inserirle:** Supabase → Authentication → Sign In / Providers → Google. In locale con la CLI: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
6. **Verifica:** accesso con un account Google di prova.
7. **Problemi comuni:** `redirect_uri_mismatch` (URI diverso da quello di Supabase).

## Resend (email degli avvisi e codici di accesso)

1. **A cosa serve:** email di avviso sui limiti e, come SMTP di Supabase, i codici di accesso.
2. **Account e piano:** [Resend](https://resend.com), piano Free (3.000 email al mese, 100 al giorno).
3. **Passaggi:** Domains → Add domain (es. `holotally.app`, regione EU) → aggiungi nel DNS i record SPF, DKIM e il record DMARC indicati → Verify. API Keys → Create API key con permesso "Sending access". In Supabase → Authentication → SMTP Settings: host `smtp.resend.com`, porta `465`, utente `resend`, password = la chiave API, mittente `avvisi@holotally.app`.
4. **Dove inserirle:** `RESEND_API_KEY` e `EMAIL_MITTENTE` (es. `HoloTally <avvisi@holotally.app>`) nei segreti delle Edge Functions.
5. **Verifica:** un codice di accesso arriva in pochi secondi e non in spam; Impostazioni → consenso email → un limite superato genera l'email.
6. **Problemi comuni:** dominio non verificato (DNS non propagato); email in spam (manca DMARC).

## Notifiche push web (VAPID)

1. **A cosa serve:** avvisi sui limiti nel browser e nella PWA.
2. **Account:** nessuno.
3. **Passaggi:** in un terminale `npx --yes web-push generate-vapid-keys`.
4. **Dove inserirle:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` + tua email) nei segreti delle Edge Functions; la stessa chiave pubblica anche come `VITE_VAPID_PUBLIC_KEY` nell'hosting.
5. **Verifica:** Impostazioni → attiva le notifiche push → "Invia una notifica di prova".
6. **Problemi comuni:** su iOS le notifiche arrivano solo se la PWA è aggiunta alla schermata Home.

## PSA Public API

1. **A cosa serve:** ricerca per certificato e dettagli delle carte graduate PSA. Senza, la ricerca mostra solo le carte già nel database.
2. **Account e piano:** account gratuito su psacard.com, poi la pagina Public API. Piano gratuito: 100 chiamate al giorno (le risposte vanno in cache in `cache_psa`).
3. **Passaggi:** accedi, genera il token di accesso dalla pagina dell'API. Leggi i termini d'uso per un prodotto commerciale.
4. **Dove inserirla:** `PSA_API_TOKEN` nei segreti delle Edge Functions.
5. **Verifica:** `/certificato` con un numero noto mostra carta e voto.

## Stripe (piano Pro, alla fine della Fase 2)

1. **A cosa serve:** abbonamento Pro. Finché `impostazioni.pro_attivo` è `false` tutto è Free e i pulsanti di pagamento non compaiono.
2. **Account:** [Stripe](https://dashboard.stripe.com), conto italiano. Serve definire prima il regime fiscale di chi vende.
3. **Passaggi:**
   1. Product catalog → prodotto "HoloTally Pro" con due prezzi ricorrenti: 2,99 € al mese e 24,99 € all'anno. La prova di 14 giorni la imposta l'app.
   2. Settings → Billing → Customer portal: attiva disdetta e cambio piano.
   3. Developers → Webhooks → Add endpoint `https://mbkumhnrkfhezxmpydfu.supabase.co/functions/v1/stripe-webhook` con gli eventi `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
   4. Settings → Tax: imposta le tasse secondo il tuo regime.
4. **Chiavi:** chiave segreta (o una restricted key con accesso a Customers, Checkout Sessions, Subscriptions, Billing Portal), segreto del webhook, ID dei due prezzi (`price_…`).
5. **Dove inserirle:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE` nei segreti delle Edge Functions.
6. **Attivazione:** in Supabase → SQL Editor: `update public.impostazioni set valore = 'true' where chiave = 'pro_attivo';`
7. **Verifica:** in modalità test, un pagamento con la carta `4242 4242 4242 4242` attiva il Pro in Impostazioni.
8. **Ambienti:** chiavi di test in sviluppo, live solo in produzione.

## Servizi senza configurazione

- **Frankfurter** (`api.frankfurter.dev`): cambio euro/dollaro della BCE, senza chiave. Lavoro `cambi`.
- **DefiLlama** (`api.llama.fi`): totali giornalieri per il controllo incrociato, senza chiave. Lavoro `controllo`.
- **Dune** (facoltativo): non usato dal codice attuale; `DUNE_API_KEY` resta per un eventuale recupero dello storico.
