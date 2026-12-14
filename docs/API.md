# API (Supabase Edge Functions)

Le API di HoloTally sono Edge Functions di Supabase in `supabase/functions/`. L'app le chiama con
`supabase.functions.invoke(nome, { body })`, che aggiunge da sola le intestazioni `Authorization` e `apikey`.

URL di base: `https://<progetto>.supabase.co/functions/v1/<nome>` (in locale `http://127.0.0.1:54321/functions/v1/<nome>`).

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
