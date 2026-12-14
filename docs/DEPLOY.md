# Pubblicazione

## Database

Le migrazioni sono in `supabase/migrations`, con il nome uguale alla versione registrata sul progetto (`supabase_migrations.schema_migrations`). Al 14/12/2026 sono tutte applicate al progetto `mbkumhnrkfhezxmpydfu`.

Nuova migrazione: crea il file con `supabase migration new <nome>`, aggiungi i test in `supabase/test/db.test.ts`, esegui `npm test`, poi pubblica con il workflow **Supabase** (`migrazioni`) oppure `supabase db push`.

## Edge Functions

Workflow GitHub **Supabase** (Actions → Supabase → Run workflow → `funzioni`), che esegue `supabase functions deploy --use-api` con `supabase/config.toml` (impostazione `verify_jwt` e mappa degli import per funzione). Le funzioni importano codice da `packages/core` e `indexer/src`: la prima pubblicazione va controllata nei log (se il bundler non include i file fuori da `supabase/`, serve spostarli o copiarli in `supabase/functions/_shared`).

Prima della pubblicazione imposta i segreti (CONFIGURAZIONE.md → Edge Functions).

## Indicizzatore

Workflow GitHub **Indicizzatore** (`.github/workflows/indicizzatore.yml`): `indicizza` ogni 5 minuti, `cambi`, `controllo`, `carte`, `regole` una volta al giorno. Resta spento finché la variabile `INDICIZZATORE_ATTIVO` non vale `true`. Avvio a mano: Actions → Indicizzatore → Run workflow.

## App

**GitHub Pages** (scelta di Nisiix, 14/12/2026): https://nisiix.github.io/HoloTally/

- Workflow `.github/workflows/pages.yml`: a ogni push su `main` (o a mano: Actions → GitHub Pages → Run workflow) esegue l'intera suite, la build con `BASE_PATH=/HoloTally/` e pubblica `app/dist`.
- Valori usati nella build: URL e chiave publishable del progetto Supabase (pubblici) scritti come predefiniti nel workflow; le variabili del repository `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_SITE_URL` li sostituiscono.
- Repository → Settings → Pages → Source: **GitHub Actions** (una sola volta).
- Le rotte senza HTML pre-generato (`/app/...`, `/accedi`, `/prova`…) sono servite da `404.html`, copia della pagina dell'app: funzionano, ma la prima risposta ha codice HTTP 404 (limite di GitHub Pages, ininfluente per gli utenti).
- GitHub Pages non legge `_headers`: niente CSP né HSTS impostati da noi (HTTPS resta forzato da GitHub). Per gli header di sicurezza serve un hosting che li supporti.
- Crawler: `robots.txt` è letto solo alla radice del dominio, quindi in una sottocartella non ha effetto; `sitemap.xml` e i link canonici usano `VITE_SITE_URL`.

**Alternativa con dominio proprio:** Cloudflare Pages o Netlify collegati al repository (build `npm run build`, output `app/dist`, `NODE_VERSION=22`, variabili `VITE_*`, `BASE_PATH` non impostato). `app/public/_redirects` serve `200.html` per le pagine senza HTML pre-generato con codice 200; `app/public/_headers` imposta gli header di sicurezza (CSP, HSTS).

Cambiando indirizzo pubblico aggiorna anche: `APP_URL` nei segreti delle Edge Functions, Site URL e Redirect URLs in Supabase Auth, le origini autorizzate di Google.

## App mobile (dopo la PWA)

`npm run build`, poi in `app/`: `npx cap add android` / `npx cap add ios`, `npx cap sync`. Le cartelle native sono ignorate da git finché non si decide di pubblicare sugli store (servono account Google Play e Apple Developer e la verifica su Sign in with Apple).

## Prima del lancio pubblico

1. Fase 0 completata: registro con `verificato = true`, fixture reali al posto di quelle sintetiche.
2. Parere legale ricevuto; privacy e termini revisionati.
3. Supabase su piano a pagamento (i progetti gratuiti si sospendono).
