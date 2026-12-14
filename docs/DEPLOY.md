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

Cloudflare Pages collegato al repository (build `npm run build`, output `app/dist`, `NODE_VERSION=22`, variabili `VITE_*`). Ogni push su `main` pubblica. `app/public/_redirects` serve `200.html` per le pagine senza HTML pre-generato; `app/public/_headers` imposta gli header di sicurezza (CSP, HSTS).

## App mobile (dopo la PWA)

`npm run build`, poi in `app/`: `npx cap add android` / `npx cap add ios`, `npx cap sync`. Le cartelle native sono ignorate da git finché non si decide di pubblicare sugli store (servono account Google Play e Apple Developer e la verifica su Sign in with Apple).

## Prima del lancio pubblico

1. Fase 0 completata: registro con `verificato = true`, fixture reali al posto di quelle sintetiche.
2. Parere legale ricevuto; privacy e termini revisionati.
3. Supabase su piano a pagamento (i progetti gratuiti si sospendono).
