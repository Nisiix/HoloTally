# HoloTally · app

App web, PWA e base per l'app mobile di HoloTally: Vue 3 + Ionic + Capacitor, design system Registro chiaro (`../design/`), testi in italiano e inglese.

## Avvio

Dalla radice del monorepo:

```bash
npm install
cp ../.env.example ../.env   # nella radice: compila le variabili VITE_* (vedi sotto)
npm run dev -w app        # http://localhost:5173
```

| Variabile | Serve a |
| --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | Iscrizione alle notifiche push (Impostazioni) |
| `VITE_SITE_URL` | URL pubblico: link canonici e `sitemap.xml` delle pagine pre-generate |

L'app e l'API sono servite dallo **stesso Worker** (`../worker/`), sulla stessa origine e alla radice del dominio: l'app chiama `/api/...` senza variabili né chiavi, con il cookie di sessione httpOnly (`credentials: 'same-origin'`). Contratto delle rotte: `../docs/API.md` (parte 1).

| Servizio dell'app | Rotte |
| --- | --- |
| `servizi/auth.ts` (Better Auth, client caricato a richiesta) | `/api/auth/*`: codice di 6 cifre per email (`emailOtp.sendVerificationOtp` + `signIn.emailOtp`), Google (`signIn.social`), `getSession`, `signOut` |
| `servizi/dati.ts` (repository) | `/api/dati/*`: righe in snake_case convertite da `modelli.ts` |
| `servizi/funzioni.ts`, `servizi/api.ts` | `POST /api/funzioni/<nome>`: anteprima, certificato, wallet-nonce, wallet-verifica, push-prova, stripe-checkout, stripe-portale, account-elimina |
| `servizi/http.ts` | `fetch` comune: timeout, JSON, errori in `CodiceErrore` |

In sviluppo (`npm run dev -w app`) Vite non ha l'API: per provarla in locale avvia il Worker (`../worker/README.md`), che serve anche `app/dist` dopo `npm run build -w app`. Configurazione dei servizi: `../docs/SERVIZI-ESTERNI.md`.

## Comandi

| Comando (dalla radice) | Cosa fa |
| --- | --- |
| `npx vitest run --project app` | Test di componenti e composables (Vitest + jsdom) |
| `npm test` | Intera suite del monorepo |
| `npm run typecheck -w app` | Controllo dei tipi (`vue-tsc`) |
| `npm run build -w app` | Typecheck, build, service worker e pagine pre-generate in `app/dist` |
| `npm run e2e -w app` | Test end-to-end con Playwright (avvia Vite da solo) |

Per Playwright serve un browser: `npx playwright install chromium`, oppure un Chrome già installato con `CHROME_PATH=/usr/bin/google-chrome npm run e2e -w app`. Le chiamate all'API nei test e2e sono simulate (`e2e/api.ts` intercetta `/api/**` sulla stessa origine), nessuna rete. Nei test unitari `fetch` è disattivato (`src/test/setup.ts`): ogni test simula le risposte che gli servono.

## Struttura

```
src/
  main.ts            avvio nel browser (i18n, router, service worker)
  entry-server.ts    rendering delle pagine pubbliche per il prerender
  config.ts          variabili VITE_*, contatti, Telefono Verde ISS
  sw.ts              service worker: file offline e notifiche push
  i18n/              it.json, en.json (tutti i testi), lingua iniziale dal browser
  stile/app.css      importa ../design/tokens.css e registro-chiaro.css, mappa le variabili Ionic sui token
  router/            rotte e guardia di autenticazione (/app/* richiede l'accesso)
  servizi/           client HTTP dell'API, accesso con Better Auth (caricato a richiesta), funzioni, repository dei dati, errori tipizzati
  composables/       sessione, piano, tema, lingua, formati, stati delle risorse, firma dei wallet, push
  componenti/        componenti rc- (StatTile, LimitBar, Card, FeatureCard, PriceCard, stati, Importo…) e layout
  pagine/pubbliche/  landing, prova, accedi, guida, piani, privacy, termini, certificato, carta, regole, ritiro, prezzi
  pagine/app/        riepilogo, wallet, limiti, carte, seguiti, report, impostazioni
e2e/                 test Playwright
scripts/prerender.ts pre-genera le pagine indicizzabili
```

Regole del codice:
- Calcoli (riepilogo, limiti, costo atteso, ritiro, export) solo con `@holotally/core`.
- Ogni pagina che carica dati usa `useRisorsa` + `StatoRisorsa`: caricamento, vuoto, errore con «Riprova», successo con toast (`useAvvisi`).
- Errori: l'API risponde `{ errore: { codice } }` (o `{ errore, messaggio }` per 429 e 503) con lo stato HTTP, Better Auth con `{ code, message }`; `servizi/errori.ts` li porta a un `CodiceErrore` tradotto in `errori.<codice>` (stato HTTP come ripiego: 401 `non_autenticato`, 429 `troppe_richieste`, 503 `servizio_non_configurato`).
- Prezzo per comprare una carta: solo tramite `CostoAccantoPrezzo.vue`, che mostra sempre accanto il costo atteso (docs/VINCOLI-LEGALI.md).
- Nessun testo nel codice: tutto in `src/i18n/*.json`. Un test controlla chiavi uguali nelle due lingue, chiavi usate esistenti e assenza di linguaggio promozionale.

## Pagine pre-generate (SEO)

`/`, `/guida`, `/privacy`, `/termini` e `/piani` escono in HTML statico al build:

1. `vite build` crea l'app e copia la pagina vuota in `dist/200.html`;
2. `vite build --ssr src/entry-server.ts` crea il renderer;
3. `scripts/prerender.ts` rende ogni pagina con `vue/server-renderer` dentro `200.html` e scrive `dist/<pagina>/index.html`.

Queste pagine non usano componenti Ionic. Nel browser l'app si monta sopra l'HTML e lo sostituisce (nessuna idratazione da allineare).

**Hosting:** la stessa pagina è copiata in `200.html` e in `404.html` (ripiego per gli hosting statici che lo usano). Sul Worker (`not_found_handling: "single-page-application"`) un percorso senza file riceverebbe `index.html`, cioè la landing pre-generata: per questo `public/_redirects` riscrive con stato 200 ogni rotta non pre-generata (`/app`, `/app/*`, `/accedi`, `/prova`, `/certificato`, `/carta/*`, `/regole`, `/ritiro`, `/prezzi`) su `/200` (non `/200.html`, a cui i Workers static assets rispondono con un 307 verso `/200`), prima i percorsi fissi e poi quelli con `*`. `src/router/redirects.test.ts` controlla che ogni rotta del router sia coperta: una nuova pagina non pre-generata va aggiunta lì. Gli URL sconosciuti mostrano la landing finché l'app non monta la pagina «non trovata». `public/_headers` limita `connect-src` a `'self'`. `BASE_PATH` (sottocartella, es. `/HoloTally/`) resta supportato al build, ma il Worker serve app e API alla radice. Dettagli: `docs/DEPLOY.md`.

## PWA

`vite-plugin-pwa` in modalità `injectManifest` compila `src/sw.ts` in `dist/sw.js` e genera `manifest.webmanifest` (italiano, `theme_color` #3E5A78, icone in `public/icons/` copiate da `design/icona/png/`). Il service worker si registra solo in produzione: ambito uguale alla cartella di pubblicazione, navigazione prima dalla rete con ripiego su `200.html` (la copia salvata viene ricostruita, perché sul Worker `/200.html` arriva tramite reindirizzamento), file dell'app dalla cache, notifiche push (`{ titolo, testo, url }`).

## Capacitor

`capacitor.config.ts`: `appId` `app.holotally`, `webDir` `dist`. Per l'app nativa (fase successiva):

```bash
npm run build -w app
cd app && npx cap add android   # oppure ios
npx cap sync
```

Le cartelle `android/` e `ios/` sono escluse da Git. Prima dell'app iOS va verificato Sign in with Apple (docs/DECISIONI.md).

## Ionic

Ionic è caricato a richiesta (`servizi/ionic.ts`) per toast, conferme e interruttori (`ion-toast`, `ion-alert`, `ion-toggle`, modalità `md`): la landing non lo scarica. Le variabili `--ion-*` puntano ai token del design system, senza valori duplicati. La navigazione usa `vue-router` con lo scorrimento della pagina, adatto a sito e PWA; per l'app nativa si potrà passare a `IonRouterOutlet` nell'area `/app`.
