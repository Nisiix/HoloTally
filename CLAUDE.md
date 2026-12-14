# CLAUDE.md

HoloTally: piattaforma di sola lettura sul mercato dei pack digitali (Collector Crypt, Courtyard, Phygitals, Beezie): spese, buyback, carte e prezzi dai dati on-chain. Leggi prima `README.md` e la cartella `docs/`.

## Regole

- **Niente pubblicità del gioco** (art. 9 Decreto Dignità): nessun link per acquistare pack, nessuna affiliazione, nessuna classifica, linguaggio neutro. Dettagli: `docs/VINCOLI-LEGALI.md`.
- **Fonti dati:** solo on-chain e API pubbliche o self-service. Mai Cardmarket, mai eBay Marketplace Insights.
- **Codice altrui:** da DefiLlama, Varible o pull request si prendono solo indirizzi e fatti; la logica si verifica e si riscrive da zero, mai copiata.
- **Indirizzi on-chain:** solo dal registro `indirizzi_piattaforma`, mai scritti a mano nel codice. Fonte iniziale: `docs/DATI-ONCHAIN.md`, da riverificare.
- **Pagamenti con carta:** mai inventati; stima = estrazioni × prezzo del pack, con flag `stimato`.
- **Tutela gratuita:** riepilogo, un limite e il suo avviso restano nel piano Free.

## Come si lavora

- Lingua: italiano per documentazione, commit e commenti; interfaccia in italiano e inglese tramite file di traduzione.
- Scelte con più alternative (architettura, dipendenze, servizi, formato dati): proponi 2-4 opzioni, la consigliata per prima, e chiedi. Registra in `docs/DECISIONI.md`.
- Test prima del codice; dopo ogni modifica esegui **l'intera suite**. Ogni decodificatore ha fixture di transazioni reali salvate e un test di non duplicazione.
- Documentazione aggiornata nello stesso commit. Nuovo servizio esterno: aggiorna `docs/SERVIZI-ESTERNI.md` e `docs/CONFIGURAZIONE.md`.
- Commit piccoli su `main`, formato `tipo: descrizione` (feat, fix, refactor, test, docs, chore, style, perf). Mai push senza richiesta. Mai segreti nei commit.
- Sicurezza: validazione degli input lato server, RLS su ogni tabella degli utenti, segreti in `.env`, nessun indirizzo o email nei log, errori all'utente senza dettagli interni.
- Interfaccia: design system Registro chiaro (`docs/DESIGN.md`, `design/`), Material Design 3, tema chiaro/scuro, WCAG 2.2 AA, stati di caricamento, vuoto, errore e successo, sezione Guida raggiungibile da ogni pagina.

## Comandi

- Installazione: `npm install` (Node 22.18+, TypeScript eseguito senza build: import con estensione `.ts`, solo sintassi cancellabile).
- Intera suite: `npm test` · una parte: `npx vitest run --project <core|supabase|indexer|app>`.
- Tipi: `npm run typecheck`, `npx tsc -p packages/core/tsconfig.json`, `npx tsc -p supabase/functions/tsconfig.json`, `cd supabase/functions && deno check --config deno.json */index.ts`.
- App: `npm run dev`, `npm run build`, e2e `npm run e2e -w app`.
- Indicizzatore: `node indexer/src/main.ts <indicizza|cambi|controllo|carte|regole>`.
- Database: le migrazioni in `supabase/migrations` si testano con PGlite (`supabase/test`); il nome di ogni file deve avere la versione registrata sul progetto Supabase.
- Calcoli solo in `packages/core`, usati da app, funzioni e indicizzatore.
