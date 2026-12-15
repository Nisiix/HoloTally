# Worker Cloudflare `holotally`

Un solo Worker (piano gratuito) serve il sito statico `app/dist` e l'API sotto `/api` sullo stesso dominio.
Rotte, accesso e API interna dell'indicizzatore: [docs/API.md](../docs/API.md). Variabili e segreti:
[docs/CONFIGURAZIONE.md](../docs/CONFIGURAZIONE.md).

| Cartella | Contenuto |
| --- | --- |
| `migrations/` | Schema D1 (SQLite), trigger, dati iniziali, tabelle di Better Auth |
| `src/dati/` | Livello dati: ogni funzione riceve l'utente e filtra per lui (al posto della RLS); operazioni dell'indicizzatore |
| `src/auth/` | Better Auth: codice via email (OTP), Google, cookie `holotally` |
| `src/rotte/` | `/api/auth`, `/api/dati`, `/api/funzioni` (gestori `gestore.ts` di `supabase/functions` riusati), `/api/interno/indicizzatore` |
| `src/servizi/` | Push web (Web Crypto), anteprima limitata, avvisi a lotti (limiti; carte e pack seguiti), servizi esterni |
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

Automatica a ogni push su `main` con `.github/workflows/cloudflare.yml` (test, build, migrazioni D1, deploy). Primo
avvio, segreti, variabili e rollback: [docs/DEPLOY.md](../docs/DEPLOY.md). A mano, dalla radice:

```bash
npx wrangler login
npm run build
npx wrangler d1 migrations apply holotally --remote --config worker/wrangler.jsonc
npx wrangler deploy --config worker/wrangler.jsonc --var APP_URL:https://holotally.<sottodominio>.workers.dev
```

## Limiti del piano gratuito

10 ms di CPU e 50 richieste esterne per invocazione, 100 parametri per istruzione D1, bundle massimo 3 MB compresso.
Per questo: niente password (solo codici monouso), anteprima limitata alle transazioni recenti, avvisi a lotti di 20,
avvisi di carte e pack seguiti in un Cron Trigger separato (al massimo 100 righe di eventi per tipo, 25 carte per le
differenze di prezzo e 30 richieste esterne per giro),
scritture dell'indicizzatore come un solo parametro JSON letto con `json_each`.
