# HoloTally

Piattaforma web e mobile che mostra, a partire dai dati pubblici della blockchain, quanto un utente ha speso nei pack digitali e quanto gli è tornato, le carte che possiede, la loro storia e i prezzi sulle varie piattaforme (Collector Crypt, Courtyard, Phygitals, Beezie). Sola lettura: non apre pack, non custodisce fondi.

**Sito:** `https://holotally.<sottodominio>.workers.dev`, Worker Cloudflare pubblicato a ogni push su `main` (vedi
[DEPLOY](docs/DEPLOY.md)). Il sottodominio è quello dell'account Cloudflare e non è ancora noto: si legge nella
dashboard o nel log del primo deploy.

## Stato

Codice completo per le funzionalità F1–F8, con test. Prima dell'apertura al pubblico restano le due verifiche del [piano](docs/PIANO.md):

- **Fase 0 · validazione dati:** i decodificatori sono provati solo su transazioni sintetiche; vanno confrontati con 3-5 wallet reali per piattaforma e gli indirizzi del registro vanno segnati come verificati.
- **Parere legale** prima del lancio pubblico (pubblicità del gioco, privacy, termini).

Cosa serve configurare a mano: [docs/SERVIZI-ESTERNI.md](docs/SERVIZI-ESTERNI.md) e la [checklist degli interventi manuali](https://claude.ai/artifact/7dVEH7sWSaX4RtgmVEz51C).

## Struttura

| Cartella | Contenuto |
| --- | --- |
| `packages/core` | Dominio condiviso: tipi, regole di calcolo, limiti, piani, firme dei wallet, costo atteso, costo di ritiro, export CSV e Koinly |
| `app` | App web, PWA e mobile (Vue 3 + Ionic + Capacitor), landing pre-generata, Guida |
| `worker` | Worker Cloudflare: sito statico, API `/api`, accesso (Better Auth), dati su D1 (`worker/migrations`), avvisi |
| `supabase/functions` | Gestori delle funzioni riusati dal Worker (wallet, anteprima, certificati, Stripe, avvisi, account) e moduli comuni |
| `indexer` | Indicizzatore on-chain e lavori schedulati (cambi, controllo DefiLlama, carte, regole) |
| `design` | Design system Registro chiaro e icone |
| `docs` | Documentazione per chi sviluppa |

## Requisiti

- Node.js 22.18 o successivo (esegue TypeScript direttamente) e npm
- Account Cloudflare (piano Workers gratuito), chiavi RPC per Solana, Polygon e Base, e gli altri servizi in [SERVIZI-ESTERNI](docs/SERVIZI-ESTERNI.md)
- Wrangler è già tra le dipendenze (`npx wrangler`)

## Installazione e avvio

```bash
npm install
cp .env.example .env          # compila i valori: docs/CONFIGURAZIONE.md
npm run dev                   # app su http://localhost:5173 (solo interfaccia)
npm run build && npx wrangler dev --config worker/wrangler.jsonc   # app + API su http://localhost:8787 (worker/README.md)
node indexer/src/main.ts indicizza   # un giro dell'indicizzatore
```

## Comandi

| Comando | Cosa fa |
| --- | --- |
| `npm test` | Intera suite: core, gestori delle funzioni, indicizzatore, app, Worker (D1 su `node:sqlite`) |
| `npx vitest run --project <core\|supabase\|indexer\|app\|worker>` | Test di una parte |
| `npm run typecheck` | Controllo dei tipi di app, indicizzatore e Worker |
| `npx tsc -p packages/core/tsconfig.json` · `npx tsc -p supabase/functions/tsconfig.json` · `npx tsc -p worker/tsconfig.json` | Tipi di core, gestori e Worker |
| `npm run build` | Build dell'app con pagine pre-generate in `app/dist` |
| `npx wrangler deploy --dry-run --config worker/wrangler.jsonc --outdir /tmp/worker-build` | Bundle del Worker senza pubblicare |
| `npm run e2e -w app` | Test end-to-end Playwright (serve un browser, vedi `app/README.md`) |
| `node indexer/src/main.ts <indicizza\|cambi\|controllo\|carte\|regole>` | Lavori dell'indicizzatore |

## Documentazione

| Documento | Contenuto |
| --- | --- |
| [PIANO](docs/PIANO.md) | Fasi, verifiche obbligatorie, rischi |
| [FUNZIONAMENTO](docs/FUNZIONAMENTO.md) | Funzionalità, piani, landing, accesso |
| [ARCHITETTURA](docs/ARCHITETTURA.md) | Componenti, cartelle, flusso dei dati, modello dati |
| [STACK](docs/STACK.md) | Tecnologie, versioni e motivazioni |
| [API](docs/API.md) | Worker: rotte, accesso, funzioni, API interna dell'indicizzatore |
| [INDICIZZATORE](docs/INDICIZZATORE.md) | Lavori, decodificatori, cosa verificare in Fase 0 |
| [DATI-ONCHAIN](docs/DATI-ONCHAIN.md) | Dove si leggono spese, buyback e carte |
| [VINCOLI-LEGALI](docs/VINCOLI-LEGALI.md) | Pubblicità del gioco, GDPR |
| [DECISIONI](docs/DECISIONI.md) | Scelte fatte e aperte |
| [CONFIGURAZIONE](docs/CONFIGURAZIONE.md) | Variabili d'ambiente |
| [SERVIZI-ESTERNI](docs/SERVIZI-ESTERNI.md) | Configurazione dei servizi esterni |
| [DEPLOY](docs/DEPLOY.md) | Pubblicazione su Cloudflare, migrazioni D1, indicizzatore, rollback |
| [DESIGN](docs/DESIGN.md) | Design system Registro chiaro |
