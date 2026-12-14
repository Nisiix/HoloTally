# Decisioni

Registro delle scelte importanti. Formato: data, decisione, alternative scartate, motivo.

Le scelte del 14/12/2026 da "Monorepo npm" in poi sono state prese in autonomia durante l'implementazione, su richiesta del titolare, scegliendo ogni volta l'opzione consigliata: si possono rivedere.

## Prese

| Data | Decisione | Alternative scartate | Motivo |
| --- | --- | --- | --- |
| 2026-12-14 | Piattaforma di sola lettura, senza servizio di opening | Offrire aperture di pack | Niente magazzino, niente gioco, niente fondi da custodire |
| 2026-12-14 | Solo dati on-chain e API pubbliche o self-service | Cardmarket, eBay Marketplace Insights | Cardmarket chiusa a nuove richieste; eBay concede l'API solo su approvazione |
| 2026-12-14 | Costo atteso di una carta incluso, in forma neutra e accanto al prezzo per comprarla | Escluderlo come rischio di pubblicità del gioco | È un'informazione utile se non diventa un invito ad aprire |
| 2026-12-14 | Esclusi verifica della casualità, classifiche dei pack, link affiliati | Includerli | Rischio di pubblicità indiretta del gioco (art. 9 Decreto Dignità) |
| 2026-12-14 | Funzionalità F1–F8, compresi portfolio multi-chain e prezzi tra piattaforme | Escludere ciò che SlabClaw già offre | Servono all'utente in un unico posto; SlabClaw copre solo Pokémon vintage |
| 2026-12-14 | Accesso con email (codice monouso) o Google; wallet collegati dopo l'accesso, con firma o in sola lettura | Accesso solo con wallet | Chi usa Courtyard con l'email ha un wallet integrato che non firma su altri siti |
| 2026-12-14 | Free con 2 wallet; Pro a 2,99 € al mese o 24,99 € all'anno, prova di 14 giorni | Free con 1 wallet; prezzo legato alla spesa | Tutela gratuita; il prezzo non deve dipendere da quanto si spende nei pack |
| 2026-12-14 | Pagamenti con Stripe solo dal sito | Acquisti in-app dagli store | Le commissioni degli store pesano troppo su 2,99 € |
| 2026-12-14 | Prima sito e PWA, poi app nativa | App nativa da subito | Meno lavoro iniziale, stesso codice con Capacitor |
| 2026-12-14 | Stack Vue 3 + Ionic + Capacitor + TypeScript, Supabase, indicizzatore TypeScript schedulato | Backend dedicato | Stack già conosciuto; l'indicizzatore resta separato per i limiti di durata delle Edge Functions |
| 2026-12-14 | Stile "Registro chiaro" con tema scuro da pulsante, trasformato in design system | Notte, Collezionista, Espressivo (quest'ultimo tenuto come confronto) | Aspetto da finanza personale, non da sito di gioco |
| 2026-12-14 | Nome: HoloTally | SlabLedger (già usato da due app di carte collezionabili), CrossPull, PackChain, RipReceipt, PullRegistry, HoloReceipt, PullJournal | Richiama le carte olografiche e il conteggio; .com e .app liberi al 14/12/2026; nessun prodotto o marchio USA omonimo trovato |
| 2026-12-14 | Colore d'accento Ardesia (#3E5A78 chiaro, #A9C1DC scuro) | Petrolio, Blu inchiostro, Blu oceano, Ametista | Sobrio e lontano dal verde del risultato positivo; tutti i testi oltre 4,5:1 nei due temi |
| 2026-12-14 | Da DefiLlama e Varible si prendono solo indirizzi ed eventi; decodificatori scritti da zero | Riusare il loro codice | Regola del progetto: il codice altrui non si copia |
| 2026-12-14 | Monorepo npm con `packages/core` condiviso da app, Edge Functions e indicizzatore | Calcoli duplicati in SQL o in ogni parte | Una sola fonte per le regole di calcolo; testata una volta |
| 2026-12-14 | TypeScript eseguito senza build (Node 22.18+ e Deno), import con estensione `.ts`, TypeScript 5.9 | Compilazione con tsc; TypeScript 7 | Stesso codice in Node e Deno; vue-tsc non è ancora garantito con TypeScript 7 |
| 2026-12-14 | Test con Vitest (unità e componenti), PGlite per migrazioni e RLS, Playwright per i flussi | Supabase locale in Docker per i test | PGlite gira ovunque, anche in CI, senza Docker |
| 2026-12-14 | Importi in micro-USDC interi; euro calcolati con il cambio BCE del giorno (Frankfurter) | Decimali in virgola mobile; cambio di un provider a pagamento | Nessun errore di arrotondamento; fonte pubblica senza chiave |
| 2026-12-14 | Chiave dei movimenti (chain, tx, indice evento, wallet) | (chain, tx, indice evento) | Lo stesso evento può riguardare due wallet seguiti (trasferimento tra utenti) |
| 2026-12-14 | Il riepilogo si calcola nell'app con `core` sui movimenti filtrati dalla RLS; nel Free la RLS mostra gli ultimi 12 mesi | Funzioni SQL di riepilogo | Una sola implementazione delle regole; il limite del piano è applicato dal database |
| 2026-12-14 | Limiti dei piani applicati da trigger del database (wallet, numero e tipo di limiti) | Solo controlli nell'app | Non aggirabili dal client |
| 2026-12-14 | Indicizzatore su GitHub Actions (cron ogni 5 minuti), acceso dalla variabile `INDICIZZATORE_ATTIVO` | Piccolo server | Gratuito con repository pubblico; nessun server da mantenere |
| 2026-12-14 | Provider consigliati: Helius (Solana) e Alchemy (Polygon, Base); il codice usa JSON-RPC standard | QuickNode | Piani gratuiti self-service; Helius offre `getAsset` per i metadati delle carte |
| 2026-12-14 | Email con Resend (avvisi e SMTP di Supabase) | Brevo, Postmark | Piano gratuito, regione UE, API semplice |
| 2026-12-14 | Hosting dell'app su Cloudflare Pages (file `_redirects` e `_headers` compatibili anche con Netlify) | Netlify, Vercel | Piano gratuito con banda illimitata. **Sostituita** dalla riga seguente |
| 2026-12-14 | Hosting dell'app su GitHub Pages in `/HoloTally/` (richiesta di Nisiix), con workflow che pubblica a ogni push su `main`; percorso configurabile con `BASE_PATH` | Cloudflare Pages (resta pronto come alternativa per un dominio proprio) | Nessun account in più; limiti: niente header di sicurezza propri, rotte dell'app servite da `404.html`. **Sostituita** dai Workers static assets |
| 2026-12-14 | Vulnerabilità degli strumenti di build risolte con `overrides` (`glob`, `minimatch` di `editorconfig`) invece di `npm audit fix --force` | Retrocedere vite-plugin-pwa a 1.1 e @vue/test-utils a 2.4.11 | Stesse versioni dei pacchetti principali, 0 vulnerabilità |
| 2026-12-14 | Pagine pubbliche pre-generate con il rendering lato server di Vue, senza Ionic; area riservata come SPA | Framework SSG dedicato | Nessuna dipendenza in più; landing indicizzabile |
| 2026-12-14 | Router Vue semplice con Ionic caricato solo dove serve (toast, conferme, interruttori) | `ion-router-outlet` ovunque | Bundle iniziale leggero e pagine pubbliche senza Ionic |
| 2026-12-14 | Collegamento dei wallet con Phantom (`signMessage`) ed EIP-1193 (`personal_sign`) senza librerie di wallet | WalletConnect, wallet-adapter | Nessuna dipendenza pesante né chiave di progetto; WalletConnect valutabile per il mobile |
| 2026-12-14 | Edge Functions con logica pura e dipendenze iniettate, Stripe via REST e firma dei webhook con WebCrypto | SDK Stripe | Gestori testabili in Node senza rete |
| 2026-12-14 | Anteprima senza accesso: lettura limitata on-chain nell'Edge Function (ultime firme / ultimi giorni), nessun salvataggio, 5 richieste all'ora per IP (hash) | Mettere in coda l'indirizzo per l'indicizzatore | Risposta immediata senza salvare dati di chi non è iscritto |
| 2026-12-14 | Progetto Supabase "HoloTally" creato su piano gratuito in eu-central-1 | Progetto creato dall'utente | Scelto dall'utente il 14/12/2026 |
| 2026-12-14 | **Migrazione a Cloudflare** (richiesta di Nisiix): un solo Worker con sito statico e API `/api`, database D1, accesso con Better Auth su D1, piano Workers gratuito | Restare su Supabase; Cloudflare Workers + Neon Postgres | Il piano Free di Supabase si mette in pausa; Nisiix vuole tutto su un solo fornitore. Supabase resta attivo finché la nuova versione non è pubblicata |
| 2026-12-14 | La protezione per riga di Postgres diventa codice: ogni funzione di `worker/src/dati` riceve l'utente autenticato e filtra `utente = ?`; il browser non accede mai al database; test di isolamento tra utenti | Accesso diretto al database dal browser | D1 non ha RLS né ruoli |
| 2026-12-14 | Limiti delle richieste di accesso (invio e verifica dei codici) sulla tabella `limiti_richieste` di D1, con chiavi HMAC di IP ed email; in più il limite in memoria di Better Auth | Tabella `rateLimit` di Better Auth (migrazione 0004); solo limite in memoria | La tabella e la funzione esistono già e valgono per tutte le istanze; nessuna migrazione; IP ed email mai in chiaro |
| 2026-12-14 | Notifiche push con Web Crypto scritte da zero (aes128gcm RFC 8291, VAPID RFC 8292), provate con il vettore della RFC | Libreria npm di web push | `@negrel/webpush` esiste solo per Deno; una dipendenza in meno nel bundle del Worker |
| 2026-12-14 | Anteprima del Worker: ultime 20 firme per conto Solana e 3 giorni su EVM, sempre `parziale: true` | Ultime 50 transazioni | Il piano gratuito concede 50 richieste esterne per invocazione: 50 transazioni ne richiedono più di 50 |
| 2026-12-14 | Avvisi con un Cron Trigger ogni 15 minuti, al massimo 20 limiti per giro a rotazione, e a fine indicizzazione | Solo dall'indicizzatore | Prima li avviava pg_cron; i lotti piccoli stanno nei 10 ms di CPU e nelle 50 richieste esterne |
| 2026-12-14 | Indicizzatore su GitHub Actions che scrive su D1 tramite un endpoint protetto del Worker; anteprima senza accesso limitata alle ultime transazioni | Cron Trigger su Workers Paid (5 $/mese) | Il piano gratuito concede 10 ms di CPU per richiesta |
| 2026-12-14 | GitHub Pages sostituito dai Workers static assets: il Worker `holotally` serve `app/dist` alla radice; workflow `cloudflare.yml` (test, build, migrazioni D1, `wrangler deploy`) a ogni push su `main`, senza deploy se manca `CLOUDFLARE_API_TOKEN`; variabili non segrete da GitHub con `--var`, `wrangler.jsonc` con valori vuoti | Cloudflare Pages separato; Workers Builds collegato al repository | Sito e API sulla stessa origine; un solo deploy; test obbligatori prima della pubblicazione; repository pubblico senza valori di configurazione |
| 2026-12-14 | File solo Supabase rimossi: `config.toml`, adattatori Deno `index.ts`, `deno.json`/`deno.lock`, `_shared` legati a supabase-js, migrazioni Postgres e test PGlite; restano i gestori `gestore.ts` e `_shared` riusati dal Worker. Lo schema vive solo in `worker/migrations` | Tenere le migrazioni Postgres come riferimento | Nessuna parte del codice le usa più; due schemi da tenere allineati sarebbero una fonte di errori. Restano nella storia di git |
| 2026-12-14 | Indicizzatore: stati, piani e metadati delle carte inviati a lotti a fine esecuzione; metadati delle carte ridotti ai campi utili e sotto i 20.000 caratteri prima dell'invio | Una richiesta per indirizzo; alzare il limite del server | Il costo per esecuzione non dipende più dal numero di indirizzi (100.000 richieste al giorno del piano Free); una carta con metadati enormi non fallisce a ogni giro |

## Aperte

| Tema | Opzioni | Proposta |
| --- | --- | --- |
| Notifiche push nell'app nativa | Firebase Cloud Messaging, OneSignal | Decidere quando si avvia l'app nativa |
| Marchio e domini di HoloTally | Registrare holotally.com e .app; marchio UE (EUIPO) o italiano (UIBM) | Registrare i domini subito; verificare TMview e UIBM prima del deposito |
| Sign in with Apple | Necessario o no per l'app iOS | Verificare le regole Apple prima dell'app nativa |
| WalletConnect per i wallet su telefono | Aggiungerlo o restare su Phantom/EIP-1193 | Valutare dopo la beta chiusa |
| Monitoraggio degli errori | Sentry, Workers Logs di Cloudflare | Proporre prima del lancio pubblico |
| Repository pubblico o privato | Pubblico (Actions gratuite) o privato (minuti limitati) | Restare pubblico finché l'indicizzatore gira su Actions |
