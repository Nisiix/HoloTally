# API

> **Migrazione a Cloudflare (14/12/2026):** la nuova API è il Worker `holotally` (`worker/`), descritto nella prima parte.
> La seconda parte descrive le Edge Functions di Supabase, in uso finché la migrazione non è pubblicata: i loro gestori
> (`supabase/functions/<nome>/gestore.ts`) sono riusati senza modifiche dal Worker, quindi formati, limiti ed errori
> delle funzioni restano quelli descritti lì.

# Parte 1 · Worker Cloudflare

Un solo Worker serve il sito statico (`app/dist`) e l'API sotto `/api` sullo **stesso dominio**
(`https://holotally.<account>.workers.dev`): niente CORS, niente token nel browser. Il browser non accede mai a D1.

## Regole comuni (Worker)

- **Formato:** JSON (`Content-Type: application/json`). Corpo massimo 4 kB per `/api/dati`, 10 kB per le funzioni
  (2 kB anteprima, 512 kB webhook), 256 kB o 1 MB per l'API interna.
- **Errori:** `{ "errore": { "codice": "…", "messaggio"?: "…" } }`, codici di `app/src/servizi/errori.ts`.
  Oltre alla tabella della parte 2: `numero_limiti` 409, `limite_solo_pro` 403, `prova_gia_usata` 409,
  `wallet_duplicato` 409; `limite_wallet` 409 aggiunge `massimo` (numero di wallet del piano). Percorso sconosciuto
  `404 non_trovato`, metodo non previsto `405 input_non_valido` con `Allow`.
- **Sessione:** cookie `__Secure-holotally.session_token` (httpOnly, Secure, SameSite=Lax, 30 giorni, rinnovato ogni
  giorno da `get-session`). Senza sessione valida le rotte dell'utente rispondono `401 non_autenticato`.
- **CSRF:** oltre a SameSite=Lax, le scritture su `/api/dati` e `/api/funzioni` con un'intestazione `Origin` diversa
  da `APP_URL` rispondono `403`. Un `Content-Length` oltre 1,1 MB risponde `400` senza leggere il corpo.
- **Intestazioni di sicurezza** su ogni risposta dell'API: HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Cross-Origin-Resource-Policy: same-origin`,
  `Cache-Control: no-store`.
- **Log:** una riga JSON per richiesta (metodo, area `api/dati`, stato, durata): mai il percorso completo, email, indirizzi, IP o token.

## Accesso (`/api/auth/*`, Better Auth 1.7)

Gestito da Better Auth su D1 (tabelle `user`, `session`, `account`, `verification`; id uuid). Client nell'app:

```ts
import { createAuthClient } from 'better-auth/vue';
import { emailOTPClient } from 'better-auth/client/plugins';
export const auth = createAuthClient({ basePath: '/api/auth', plugins: [emailOTPClient()] }); // stessa origine: baseURL facoltativo

await auth.emailOtp.sendVerificationOtp({ email, type: 'sign-in' }); // POST /api/auth/email-otp/send-verification-otp
await auth.signIn.emailOtp({ email, otp });                          // POST /api/auth/sign-in/email-otp (crea l'utente se nuovo)
await auth.signIn.social({ provider: 'google', callbackURL: '/app' }); // POST /api/auth/sign-in/social → redirect a Google
const sessione = auth.useSession();  // o await auth.getSession()    // GET  /api/auth/get-session
await auth.signOut();                                                // POST /api/auth/sign-out
```

- **Codice:** 6 cifre, valido 10 minuti, 5 tentativi, salvato come hash. Email con Resend in italiano o inglese
  (da `Accept-Language`). Senza `RESEND_API_KEY`/`EMAIL_MITTENTE` l'invio risponde `503 servizio_non_configurato`.
- **Limiti** (tabella `limiti_richieste`, chiavi HMAC con `LIMITI_RICHIESTE_SALE`): invio 10 codici all'ora per IP e 5 per
  email, verifica 30 tentativi all'ora per IP → `429 troppe_richieste`. In più il limite in memoria di Better Auth.
- **Google:** attivo solo con `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`; URI di reindirizzamento da registrare su Google
  Cloud: `<APP_URL>/api/auth/callback/google`. Gli account con la stessa email verificata vengono collegati.
- Origine controllata (`trustedOrigins` = origine di `APP_URL`); le risposte d'errore di Better Auth hanno il suo formato
  (`{ code, message }`), gestito dal client.

## Dati (`/api/dati`)

Le risposte sono le righe del livello dati (`worker/src/dati/tipi.ts`): nomi delle colonne in snake_case, booleani veri,
JSON già letto; `utente` e id Stripe non compaiono. Date ISO 8601; `null` quando la riga non esiste.

| Metodo e percorso | Sessione | Corpo / query | Risposta |
| --- | --- | --- | --- |
| `GET /pro-attivo` | no | | `{ proAttivo }` |
| `GET /cambi?dal=` | no | `dal` data facoltativa | `RigaCambio[]` (con l'ultimo giorno precedente) |
| `GET /carte/:id` | no | id intero | `RigaCarta \| null` |
| `GET /carte/:id/passaggi` | no | | `RigaPassaggio[]` dal più recente |
| `GET /certificati/:numero/carte` | no | 1-40 caratteri `[A-Za-z0-9-]` | `RigaCarta[]` |
| `GET /regole?limite=&offset=` | no | limite 1-1000 (predefinito 1000) | `RigaRegola[]` dalla più recente |
| `GET /regole/:piattaforma/:pack` | no | | `RigaRegola \| null` (versione attuale) |
| `GET /tariffe-ritiro?paese=IT` | no | 2 lettere maiuscole | `RigaTariffa[]` (una per piattaforma) |
| `GET /piano` | sì | | `{ piano: 'free' \| 'pro' }` |
| `GET /abbonamento` | sì | | `RigaAbbonamento \| null` |
| `POST /prova` | sì | | `{ provaFino }`; `pro_non_attivo`, `prova_gia_usata` |
| `GET /esportazione` | sì | | tutti i dati dell'utente (GDPR art. 20), come allegato |
| `GET /wallet` | sì | | `RigaWallet[]` |
| `POST /wallet` | sì | `{ indirizzo, famiglia?, etichetta? }` | `201 RigaWallet` (sola lettura); `limite_wallet`, `wallet_duplicato` |
| `PATCH /wallet/:id` | sì | `{ etichetta }` (max 40, vuota = null) | `204`; `404` se non è dell'utente |
| `DELETE /wallet/:id` | sì | | `204` (anche se non esiste) |
| `GET /movimenti?dal=&al=` | sì | istanti ISO (dal incluso, al escluso) | `RigaMovimento[]` (Free: ultimi 12 mesi) |
| `GET /carte` | sì | | `RigaCarta[]` possedute dai wallet dell'utente |
| `GET /limiti` | sì | | `RigaLimite[]` |
| `POST /limiti` | sì | `{ periodo, piattaforma, importoEur, canale, attivo }` | `201 RigaLimite`; `numero_limiti`, `limite_solo_pro` |
| `PUT /limiti/:id` | sì | come sopra | `204`; `404` se non è dell'utente |
| `DELETE /limiti/:id` | sì | | `204` |
| `GET /preferenze` | sì | | `RigaPreferenze \| null` |
| `PUT /preferenze` | sì | `{ lingua: 'it'\|'en', consensoEmail, consensoPush }` | `RigaPreferenze` salvata |
| `PUT /iscrizioni-push` | sì | `{ endpoint (https), p256dh, auth }` | `204`; endpoint di un altro utente `401` |
| `DELETE /iscrizioni-push` | sì | `{ endpoint }` nel corpo (mai nell'URL, che finisce nei log) | `204` |

## Funzioni (`POST /api/funzioni/<nome>`) e webhook

Stessi corpi, risposte, limiti ed errori della parte 2; l'utente viene dal cookie invece che da `Authorization`.
`anteprima`, `certificato` (solo POST), `wallet-nonce`, `wallet-verifica`, `push-prova`, `stripe-checkout`,
`stripe-portale`, `account-elimina`. Webhook Stripe: `POST /api/stripe-webhook` (URL da registrare su Stripe).

Differenze dal Worker:

- **anteprima** è sempre parziale per stare nei limiti del piano gratuito (10 ms di CPU, 50 richieste esterne): Solana
  legge le ultime 20 firme di ogni conto, EVM gli ultimi 3 giorni. La risposta aggiunge
  `{ "parziale": true, "limiteTransazioni": 20, "transazioni": <tx distinte con movimenti> }`.
- **account-elimina** cancella anche i cookie di sessione (`Set-Cookie` con `Max-Age=0`); le sessioni nel database
  spariscono a cascata con l'utente.
- **push** web con Web Crypto (`aes128gcm`, RFC 8291; VAPID RFC 8292) in `worker/src/servizi/webpush.ts`.

## Avvisi

Cron Trigger ogni 15 minuti (`*/15 * * * *`) e `POST /api/interno/indicizzatore/avvisi` a fine indicizzazione. Ogni giro
valuta al massimo 20 limiti non ancora avvisati nel periodo, a rotazione (`worker/src/servizi/avvisi.ts`); logica e
testi del gestore `avvisi`. Ogni giorno alle 03:17 UTC un secondo Cron Trigger elimina i nonce scaduti.

## API interna dell'indicizzatore (`/api/interno/indicizzatore`)

Per l'indicizzatore su GitHub Actions, che implementerà `RepositoryIndicizzatore` (`indexer/src/repository/tipi.ts`)
con chiamate HTTP. `Authorization: Bearer <INDICIZZATORE_TOKEN>` confrontato a tempo costante: assente o sbagliato
`403 non_autenticato`; token non configurato sul Worker `503`. Corpi JSON con i nomi camelCase dei tipi di `tipi.ts`;
ogni campo è validato (`400 input_non_valido` e nulla viene scritto). Lotti al massimo di 500 voci (cambi 1000,
controlli e carte 100); corpo massimo 1 MB per movimenti e carte, 256 kB per il resto. Ogni scrittura è idempotente.

| Metodo e percorso | Metodo del repository | Corpo | Risposta |
| --- | --- | --- | --- |
| `GET /registro` | `caricaRegistro` | | `{ indirizzi: IndirizzoPiattaforma[] }` |
| `POST /indirizzi` | `salvaIndirizzi` | `{ voci: IndirizzoPiattaforma[] }` | `{ ok }` (duplicati ignorati) |
| `POST /movimenti` | `salvaMovimenti` | `{ movimenti: Movimento[] }` (con `cartaRif`, `controparte`) | `{ salvati }`; carte e passaggi nello stesso batch |
| `POST /acquisti-pack` | `haAcquistiPack` | `{ wallet, piattaforma }` | `{ presenti }` |
| `POST /stati/da-leggere` | `statiDaLeggere` | `{ ora, limite (1-500), chain: Chain[] }` | `{ stati: StatoIndirizzo[] }` |
| `POST /stati` | `aggiornaStato` (a lotti) | `{ stati: StatoIndirizzo[] }` | `{ aggiornati }` (solo righe esistenti) |
| `POST /piani` | `pianoMigliore` (a lotti) | `{ indirizzi: { chain, indirizzo }[] }` | `{ piani: ('pro' \| 'free' \| null)[] }` nello stesso ordine |
| `GET /impostazioni/:chiave` | `leggiImpostazione` | chiavi `indicizzatore_*` e `pro_attivo` | `{ valore }` (`null` se assente) |
| `PUT /impostazioni/:chiave` | `scriviImpostazione` | `{ valore }`, solo chiavi `indicizzatore_*` | `{ ok }` |
| `GET /cambi/ultimo` | `ultimoGiornoCambio` | | `{ giorno \| null }` |
| `POST /cambi` | `salvaCambi` | `{ cambi: CambioGiorno[] }` | `{ ok }` |
| `POST /controlli/totale-giorno` | `totaleAcquistiGiorno` | `{ giorno, piattaforma }` | `{ totaleMicro }` |
| `POST /controlli` | `salvaControlli` | `{ controlli: ControlloTotale[] }` | `{ ok }` |
| `GET /regole/sorgenti` | `sorgentiAttive` | | `{ sorgenti: SorgenteRegole[] }` |
| `POST /regole/ultimo-hash` | `ultimoHash` | `{ piattaforma, packSlug }` | `{ hash \| null }` |
| `POST /regole` | `inserisciRegola` | `{ regola: NuovaRegola }` | `{ ok }` |
| `POST /regole/lettura` | `segnaLettura` | `{ url, ora }` | `{ ok }` |
| `POST /carte/da-aggiornare` | `carteDaAggiornare` | `{ limite (1-500), primaDi }` | `{ carte: CartaDaAggiornare[] }` |
| `POST /carte` | `aggiornaCarta` (a lotti) | `{ carte: { id, dati: DatiCarta, ora }[] }` | `{ aggiornate }` |
| `POST /avvisi` | (`chiamaAvvisi`) | `{}` | `{ limiti, avvisati, senzaConsenso, errori }` |

Note per il client HTTP: rimandare in lotti da 500 (D1 accetta al massimo 100 parametri per istruzione, qui ogni lotto
è un solo parametro JSON); su `5xx` o errore di rete ritentare (le scritture sono idempotenti), mai su `4xx`;
`POST /avvisi` una sola volta.

# Parte 2 · Edge Functions di Supabase (in dismissione)

URL di base: `https://<progetto>.supabase.co/functions/v1/<nome>` (in locale `http://127.0.0.1:54321/functions/v1/<nome>`).
L'app le chiama con `supabase.functions.invoke(nome, { body })`, che aggiunge da sola le intestazioni `Authorization` e `apikey`.

## Regole comuni

- **Formato:** richieste e risposte in JSON (`Content-Type: application/json`). Corpo massimo 10 kB, salvo dove indicato.
- **CORS:** è consentita solo l'origine di `APP_URL`; sullo stack locale anche `http://localhost:*` e `http://127.0.0.1:*`.
  Le richieste `OPTIONS` rispondono `204`.
- **Autenticazione:**
  - *utente*: `Authorization: Bearer <access token di Supabase Auth>`. Il gateway di Supabase verifica il JWT
    (`verify_jwt = true`) e la funzione legge l'utente con `auth.getUser`.
  - *anonima*: nessun token; limite per IP.
  - *server*: `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`, confrontata a tempo costante.
  - *Stripe*: firma `Stripe-Signature`.
- **Metodi:** un metodo non previsto risponde `405` con codice `input_non_valido`.
- **Errori:** sempre `{ "errore": { "codice": "…", "messaggio": "…" } }`; `messaggio` è facoltativo, in italiano e
  senza dettagli interni. L'app traduce il `codice`.

| Codice | HTTP | Significato |
| --- | --- | --- |
| `non_autenticato` | 401 | Token assente o non valido |
| `input_non_valido` | 400 (405 per il metodo) | Parametri mancanti o non validi |
| `limite_wallet` | 409 | Raggiunto il numero massimo di wallet del piano (Free 2, Pro 20) |
| `firma_non_valida` | 400 | Firma del wallet o del webhook non valida |
| `nonce_scaduto` | 410 | Richiesta di firma scaduta (10 minuti) o già usata |
| `troppe_richieste` | 429 | Superato il limite di richieste |
| `servizio_non_configurato` | 503 | Manca una variabile d'ambiente necessaria |
| `pro_non_attivo` | 403 | Il piano Pro non è ancora in vendita (`impostazioni.pro_attivo = false`) |
| `non_trovato` | 404 | Risorsa inesistente o di un altro utente |
| `errore_interno` | 500 | Errore imprevisto (registrato nei log senza dati personali) |

- **Log:** una riga JSON per evento (`livello`, `funzione`, `evento`, durata, stato). Indirizzi, email, importi,
  IP, token ed endpoint push non vengono mai scritti.
- **Chiamate esterne** (Stripe, PSA, Resend, RPC): timeout di 10 secondi.

## Wallet

### `POST wallet-nonce` (utente)

Prepara il messaggio da firmare per collegare un wallet verificato.

Richiesta: `{ "indirizzo": "0x… | <base58 Solana>" }`. Gli indirizzi EVM con maiuscole devono avere il checksum EIP-55 corretto.

Risposta `200`:

```json
{ "nonceId": "uuid", "messaggio": "holotally.app vuole verificare che questo wallet è tuo.\n…", "famiglia": "evm" }
```

- La famiglia (`solana` o `evm`) si riconosce dall'indirizzo, che viene normalizzato (EVM in minuscolo).
- Il messaggio (`creaMessaggioFirma` di `@holotally/core`) contiene dominio di `APP_URL`, indirizzo, rete, nonce,
  emissione e scadenza (10 minuti).
- Limite: 20 richieste all'ora per utente.
- Errori: `non_autenticato`, `input_non_valido`, `troppe_richieste`, `servizio_non_configurato` (manca `APP_URL`).

### `POST wallet-verifica` (utente)

Richiesta: `{ "nonceId": "uuid", "firma": "…", "etichetta": "Principale" }` (`etichetta` facoltativa, massimo 40 caratteri).

- Firma Solana in base58 (ed25519 sui byte UTF-8 del messaggio); firma EVM `0x…` di 65 byte (EIP-191, `personal_sign`).
- Il nonce deve essere dell'utente, non usato e non scaduto. Dopo una firma valida viene segnato come usato
  (una sola volta anche con richieste simultanee).
- Il wallet viene inserito come `verificato`, oppure promosso se era già in sola lettura. Il trigger del database
  applica il numero massimo di wallet del piano.

Risposta `200`:

```json
{ "wallet": { "id": "uuid", "famiglia": "solana", "indirizzo": "…", "etichetta": "Principale", "stato": "verificato" } }
```

Errori: `non_autenticato`, `input_non_valido`, `non_trovato` (nonce inesistente o di un altro utente),
`nonce_scaduto`, `firma_non_valida` (il nonce resta utilizzabile fino alla scadenza), `limite_wallet`.

## Dati pubblici (senza accesso)

### `POST anteprima` (anonima)

Legge i movimenti di un indirizzo incollato, **senza salvarlo**.

Richiesta: `{ "indirizzo": "…" }` (massimo 2 kB).

Risposta `200`:

```json
{ "movimenti": [ { "chain": "solana", "tx": "…", "indiceEvento": 0, "data": "2026-12-01T10:00:00Z", "wallet": "…",
  "piattaforma": "collector_crypt", "tipo": "acquisto_pack", "importoMicro": 25000000, "token": "USDC", "stimato": false } ],
  "parziale": false, "chainLette": ["solana"] }
```

- `movimenti` hanno il formato `Movimento` di `@holotally/core` (importi in micro-USDC).
- `parziale: true` se la lettura si è fermata prima dello storico completo; `chainLette` elenca le chain lette.
- Il registro degli indirizzi delle piattaforme si legge da `indirizzi_piattaforma`; la lettura on-chain è
  `leggiAnteprima` di `indexer/src/anteprima.ts`.
- Limite: **5 richieste all'ora per IP**. Nel database finisce solo `HMAC-SHA256(IP, LIMITI_RICHIESTE_SALE)`.
- Errori: `input_non_valido`, `troppe_richieste`, `servizio_non_configurato` (manca il sale o l'RPC della famiglia
  dell'indirizzo), `errore_interno`.

### `GET certificato?grader=PSA&numero=…` (anonima)

Anche `POST` con `{ "grader": "PSA", "numero": "…" }`, comodo con `functions.invoke`.

- `grader`: per ora solo `PSA` (maiuscole o minuscole). `numero`: solo cifre, da 5 a 12.
- Cerca le carte indicizzate con quel certificato e i dettagli dalla PSA Public API
  (`GET https://api.psacard.com/publicapi/cert/GetByCertNumber/<numero>`, `Authorization: bearer <PSA_API_TOKEN>`).
- Cache nella tabella `cache_psa`: certificati trovati per 30 giorni, "non trovato" per 1 giorno. Se PSA non risponde,
  supera il limite giornaliero (100 chiamate nel piano gratuito) o il token manca, `certificato` è `null` e le carte
  restano; la cache non è obbligatoria per il funzionamento.
- Limite: **5 richieste all'ora per IP** (contatore separato da `anteprima`).

Risposta `200`:

```json
{
  "certificato": { "grader": "PSA", "numero": "12345678", "anno": "1999", "marca": "POKEMON GAME", "categoria": "TCG CARDS",
    "numeroCarta": "4", "soggetto": "CHARIZARD-HOLO", "varieta": "1ST EDITION", "voto": "GEM MT 10",
    "descrizioneVoto": "GEM MT 10", "popolazione": 121, "popolazioneSuperiore": 0 },
  "carte": [ { "id": 7, "piattaforma": "collector_crypt", "nome": "Charizard", "voto": "10" } ]
}
```

Errori: `input_non_valido`, `troppe_richieste`, `servizio_non_configurato` (manca il sale).

## Abbonamento Pro (Stripe)

### `POST stripe-checkout` (utente)

Richiesta: `{ "intervallo": "mese" | "anno" }`. Risposta `200`: `{ "url": "https://checkout.stripe.com/…" }`.

- Rifiuta con `pro_non_attivo` finché `impostazioni.pro_attivo` è `false`.
- Crea il cliente Stripe alla prima volta (chiave di idempotenza per utente) e lo salva in `abbonamenti.stripe_customer`;
  poi lo riusa.
- Sessione Checkout in modalità abbonamento con il prezzo `STRIPE_PRICE_MENSILE` o `STRIPE_PRICE_ANNUALE`,
  `client_reference_id` = id utente, `metadata.utente` sulla sessione e sull'abbonamento.
- `subscription_data.trial_period_days = 14` solo se `abbonamenti.prova_usata` è falso.
- Ritorno: `APP_URL/app/impostazioni?checkout=completato` o `?checkout=annullato`.
- Se l'utente ha già un abbonamento in corso (`active`, `trialing`, `past_due`, `unpaid`, `incomplete`) restituisce
  l'URL del portale clienti invece di un secondo checkout.

Errori: `non_autenticato`, `input_non_valido`, `pro_non_attivo`, `servizio_non_configurato`, `errore_interno`.

### `POST stripe-portale` (utente)

Risposta `200`: `{ "url": "https://billing.stripe.com/…" }`, portale clienti con ritorno su `APP_URL/app/impostazioni`.
Errori: `non_autenticato`, `non_trovato` (nessun cliente Stripe), `servizio_non_configurato`.

### `POST stripe-webhook` (Stripe)

Senza JWT (`verify_jwt = false`). Verifica di `Stripe-Signature`: HMAC-SHA256 di `${t}.${corpo}` con
`STRIPE_WEBHOOK_SECRET`, confronto a tempo costante con ogni firma `v1`, tolleranza di 5 minuti sul timestamp.
Corpo massimo 512 kB.

| Evento | Effetto |
| --- | --- |
| `checkout.session.completed` | Utente da `client_reference_id` (o `metadata.utente`); con un abbonamento ne legge lo stato da Stripe e aggiorna `abbonamenti`, altrimenti salva solo il cliente |
| `customer.subscription.created`, `updated`, `deleted` | Utente da `metadata.utente` o dal cliente; aggiorna `abbonamenti` |
| altri | Ignorati con `200` |

Colonne aggiornate: `stato` (stato Stripe), `intervallo` (`mese`/`anno`), `scadenza` (= `current_period_end`,
dall'abbonamento o dalle sue voci con le versioni API recenti), `stripe_customer`, `stripe_subscription`,
`prova_usata = true` se l'abbonamento ha avuto una prova (mai riportata a falso).

Con `STRIPE_SECRET_KEY` lo stato si rilegge da Stripe (`GET /v1/subscriptions/<id>`), così l'ordine di arrivo degli
eventi non conta; ogni scrittura imposta valori assoluti, quindi ripetere un evento è innocuo (idempotenza).

Risposte: `200 { "ricevuto": true }`; `400 firma_non_valida`; `503 servizio_non_configurato` (manca il segreto);
`500` se Stripe non risponde (Stripe ritenta).

Eventi da attivare nella dashboard Stripe: `checkout.session.completed`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`.

## Avvisi e notifiche

### `POST avvisi` (server)

`Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`; `verify_jwt = false` perché il controllo è interno.

Per ogni limite attivo:

1. spesa del periodo (inizio con `inizioPeriodo`, fuso Europe/Rome) dagli acquisti di pack dei wallet dell'utente,
   convertiti in euro con `cambi_eur` (`spesaDal`);
2. `valutaLimite` decide se avvisare (superato e non già avvisato nel periodo);
3. invio sul canale del limite **solo con il consenso** in `preferenze` (`consenso_email` o `consenso_push`),
   nella lingua delle preferenze:
   - email con Resend (`POST https://api.resend.com/emails`, chiave di idempotenza per limite e periodo);
   - push web VAPID a tutte le iscrizioni dell'utente; quelle che rispondono 404 o 410 vengono eliminate;
4. `ultimo_avviso` aggiornato solo se l'avviso è partito.

Senza consenso l'avviso non parte e non viene segnato, quindi parte alla prima esecuzione dopo il consenso.
Un errore su un limite non ferma gli altri.

Risposta `200`: `{ "limiti": 3, "avvisati": 1, "senzaConsenso": 1, "errori": 0 }`. Errori: `non_autenticato`.

Testo dell'email (italiano; in inglese con lingua `en`): "Hai raggiunto il limite di 100,00 € che hai impostato per
dicembre.", la spesa del periodo, il link per modificare il limite, il motivo dell'email e il riferimento al
Telefono Verde Nazionale per le problematiche legate al gioco d'azzardo dell'ISS (800 558 822). Nessun invito a giocare.

Contenuto delle notifiche push (letto dal service worker dell'app):

```json
{ "titolo": "Limite di spesa raggiunto", "testo": "Hai raggiunto il limite di …", "url": "https://…/app/limiti", "tag": "limite-<id>" }
```

Esecuzione pianificata consigliata (ogni 15 minuti, con le estensioni `pg_cron` e `pg_net` e la chiave nel Vault):

```sql
select cron.schedule('avvisi-limiti', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://<progetto>.supabase.co/functions/v1/avvisi',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
    ),
    body := '{}'::jsonb
  );
$$);
```

### `POST push-prova` (utente)

Invia una notifica di prova a tutte le iscrizioni push dell'utente (non richiede `consenso_push`: la chiede l'utente).

Risposta `200`: `{ "inviate": 1, "scadute": 0 }` (le scadute vengono eliminate). Limite: 5 all'ora per utente.
Errori: `non_autenticato`, `non_trovato` (nessuna iscrizione), `troppe_richieste`, `servizio_non_configurato` (chiavi VAPID mancanti).

## Account (GDPR)

### `POST account-elimina` (utente)

Cancellazione completa: annulla subito l'eventuale abbonamento Stripe (`DELETE /v1/subscriptions/<id>`; un 404 è
considerato già annullato), poi elimina l'utente con `auth.admin.deleteUser`. Le tabelle degli utenti hanno
`ON DELETE CASCADE`. Se l'annullamento su Stripe fallisce, l'account **non** viene eliminato (risposta `500`) per
non lasciare un abbonamento che continua ad addebitare.

Risposta `200`: `{ "ok": true }`. Errori: `non_autenticato`, `servizio_non_configurato` (abbonamento attivo ma
Stripe non configurato), `errore_interno`.

L'esportazione dei dati è la funzione del database `esporta_dati()` (RPC, utente autenticato).

## Variabili d'ambiente delle funzioni

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (fornite da Supabase), `APP_URL`, `LIMITI_RICHIESTE_SALE`,
`SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL`, `PSA_API_TOKEN`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`STRIPE_PRICE_MENSILE`, `STRIPE_PRICE_ANNUALE`, `RESEND_API_KEY`, `EMAIL_MITTENTE`, `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` (formato base64url di web-push), `VAPID_SUBJECT` (`mailto:…` o URL). Significato: `docs/CONFIGURAZIONE.md`.

## Struttura del codice

- `supabase/functions/<nome>/index.ts`: avvio (`Deno.serve`), variabili d'ambiente, client e servizi.
- `supabase/functions/<nome>/gestore.ts`: logica con dipendenze iniettate, senza `npm:`/`jsr:` né globali Deno;
  testata con Vitest in Node (`gestore.test.ts`).
- `supabase/functions/_shared/`: risposte ed errori (`http.ts`), CORS, autenticazione, validazione, log, timeout,
  limite delle richieste, Stripe, email, push e repository sul database (`repository.ts`, solo per gli index).
- `supabase/functions/deno.json`: import map (`@holotally/core` → `packages/core/src`).

Comandi: `npx vitest run --project supabase` (test), `npx tsc -p supabase/functions/tsconfig.json` (tipi dei gestori in
Node), `cd supabase/functions && deno check --config deno.json */index.ts` (tipi in Deno), `deno lint --config deno.json`.
