# API

L'API è il Worker Cloudflare `holotally` (`worker/`), descritto nella prima parte. La seconda parte descrive corpi,
limiti ed errori delle funzioni, la cui logica sta nei gestori `supabase/functions/<nome>/gestore.ts` (nati come Edge
Functions di Supabase e riusati senza modifiche dal Worker).

# Parte 1 · Worker Cloudflare

Un solo Worker serve il sito statico (`app/dist`) e l'API sotto `/api` sullo **stesso dominio**
(`https://holotally.<account>.workers.dev`): niente CORS, niente token nel browser. Il browser non accede mai a D1.

## Regole comuni (Worker)

- **Formato:** JSON (`Content-Type: application/json`). Corpo massimo 4 kB per `/api/dati`, 10 kB per le funzioni
  (2 kB anteprima, 512 kB webhook), 256 kB o 1 MB per l'API interna.
- **Errori:** `{ "errore": { "codice": "…", "messaggio"?: "…" } }`, codici di `app/src/servizi/errori.ts`.
  Oltre alla tabella della parte 2: `numero_limiti` 409, `limite_solo_pro` 403, `prova_gia_usata` 409,
  `wallet_duplicato` 409, `numero_massimo` 409; `limite_wallet` e `numero_massimo` aggiungono `massimo` (numero massimo
  del piano). Percorso sconosciuto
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
| `GET /piano` | sì | | `{ piano: 'free' \| 'pro', accountTest, proForzato }` (vedi «Account di test») |
| `GET /abbonamento` | sì | | `RigaAbbonamento \| null` |
| `POST /prova` | sì | | `{ provaFino }`; `pro_non_attivo`, `prova_gia_usata` |
| `GET /account-test` | sì | | `{ proForzato }`; `404 non_trovato` se l'utente non è un account di test |
| `PUT /account-test` | sì | `{ proForzato: boolean }` (nessun altro campo) | `{ proForzato }` salvato; `404 non_trovato` se l'utente non è un account di test (nessuna riga creata) |
| `GET /esportazione` | sì | | tutti i dati dell'utente (GDPR art. 20), come allegato; `account_test` (`{ pro_forzato, aggiornato }` o `null`) |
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
| `GET /carte-seguite` | sì | | `RigaCartaSeguita[]` (ogni piano) |
| `POST /carte-seguite` | Pro | `{ cartaId, sogliaDifferenzaPct? }` | `201 RigaCartaSeguita`; `limite_solo_pro`, `numero_massimo` |
| `PUT /carte-seguite/:cartaId` | Pro | `{ sogliaDifferenzaPct }` (intero 5-200 o `null`) | `204`; `404` se non la segue |
| `DELETE /carte-seguite/:cartaId` | sì | | `204` (ogni piano, anche se non la segue) |
| `GET /pack-seguiti` | sì | | `RigaPackSeguitoDettaglio[]` (ogni piano) |
| `POST /pack-seguiti` | Pro | `{ piattaforma, packSlug }` | `201 RigaPackSeguitoDettaglio`; `404` pack sconosciuto; `numero_massimo` |
| `DELETE /pack-seguiti/:piattaforma/:pack` | sì | | `204` (ogni piano) |
| `GET /ritiro/confronto?valoreEur=&paese=IT` | Pro | `valoreEur` 0-1.000.000, al massimo 2 decimali | `ConfrontoRitiro` |
| `GET /carte-ritiro` | sì | | `RigaCartaRitiro[]` (ogni piano) |
| `POST /carte-ritiro` | Pro | `{ cartaId?, etichetta?, valoreEur }` | `201 RigaCartaRitiro`; `numero_massimo` |
| `PUT /carte-ritiro/:id` | Pro | come sopra | `204`; `404` se non è dell'utente |
| `DELETE /carte-ritiro/:id` | sì | | `204` (ogni piano) |
| `GET /carte-ritiro/:id/confronto?paese=IT` | Pro | | `ConfrontoRitiro` con il valore salvato; `404` se non è dell'utente |

### Account di test (Pro di prova)

Solo per gli account che il manutentore ha segnato a mano nella tabella `account_test` di D1
([CONFIGURAZIONE.md](CONFIGURAZIONE.md#account-di-test-pro-di-prova)); nessuna rotta crea la riga. `PUT /account-test`
cambia solo `pro_forzato` dell'utente della sessione: acceso, la vista `piano_utenti` dà `pro` a quell'account anche con
`pro_attivo` spento, quindi trigger, funzioni Pro e avvisi lo trattano come un abbonato; gli altri utenti non cambiano.
`GET /piano` riporta già `accountTest` (vero solo per un account di test) e `proForzato`, così l'app decide se mostrare
la sezione nelle Impostazioni senza una richiesta in più.

### Funzioni Pro: carte e pack seguiti, costo di ritiro

"Pro" nella tabella: con un altro piano `403 { "errore": { "codice": "limite_solo_pro" } }` (stesso codice dei limiti,
già tradotto dall'app). Elenchi ed eliminazioni restano disponibili in ogni piano, così chi torna al Free vede e toglie
ciò che aveva salvato; gli avvisi però partono solo per gli utenti Pro. Massimi del Pro (`REGOLE_PIANO.pro` in
`packages/core/src/piani.ts`, applicati dai trigger di D1): **100 carte seguite, 50 pack seguiti, 50 carte salvate** →
`409 { "errore": { "codice": "numero_massimo", "massimo": 100 } }`. `numero_massimo` è un codice nuovo: l'app lo
aggiunge a `CODICI_ERRORE` con la traduzione `errori.numero_massimo`.

Nelle risposte le righe del database sono in snake_case, gli oggetti calcolati da `@holotally/core` (`differenza`,
`ConfrontoRitiro`) in camelCase. Importi on-chain in micro-USDC interi, importi del ritiro in euro.

**Validazione:** `cartaId` intero ≥ 1 (una carta inesistente risponde `400 input_non_valido`); `sogliaDifferenzaPct`
intero tra 5 e 200 (`SOGLIA_DIFFERENZA_PCT` di core), `null` spegne l'avviso sulla differenza di prezzo, assente nel
`POST` vale 20; `packSlug` 1-100 caratteri `[A-Za-z0-9._-]`, il pack deve esistere in `regole_pack` o
`sorgenti_regole` (altrimenti `404 non_trovato`); `etichetta` 1-80 caratteri (vuota = `null`); serve `cartaId` o
`etichetta`; `valoreEur` numero JSON tra 0 e 1.000.000; `paese` 2 lettere maiuscole; `:id` delle carte salvate uuid.

```ts
interface RigaCartaSeguita {
  carta_id: number;
  creato: string;                        // ISO 8601
  soglia_differenza_pct: number | null;  // null = avviso sulla differenza spento
  carta: {
    id: number; piattaforma: Piattaforma; chain: Chain; nome: string | null; grader: string | null; voto: string | null;
    certificato: string | null;
    proprietario: string | null;         // proprietario attuale (indirizzo pubblico on-chain)
    valore_dichiarato_micro: number | null;
    aggiornato: string;
  };
  // Ultima vendita on-chain sul mercato (passaggi 'vendita'/'acquisto_mercato' con prezzo, o carte.ultima_vendita_micro).
  ultima_vendita: { prezzo_micro: number; data: string; piattaforma: Piattaforma | null; tipo: TipoMovimento | null } | null;
  // Stessa carta graduata (stesso grader e certificato) su più piattaforme; null con meno di due piattaforme con un prezzo.
  differenza: {
    prezzi: { piattaforma: Piattaforma; cartaId: number; micro: number; fonte: 'vendita' | 'valore_dichiarato'; il: string }[];
    minimoMicro: number; massimoMicro: number; differenzaMicro: number;
    differenzaPct: number;               // (massimo − minimo) / minimo × 100, al decimo
  } | null;
}

interface RigaPackSeguitoDettaglio {
  piattaforma: Piattaforma; pack_slug: string; creato: string;
  nome: string | null;                   // dalla versione attuale delle regole; null se non ancora letta
  ultima_modifica: string | null;        // letto_il della versione attuale
}

interface RigaCartaRitiro {
  id: string;                            // uuid
  carta_id: number | null; etichetta: string | null;
  nome: string | null;                   // nome della carta indicizzata, se collegata
  valore_eur: number; creato: string; aggiornato: string;
}

interface ConfrontoRitiro {
  valoreEur: number; paese: string;
  // Una voce per piattaforma nell'ordine fisso collector_crypt, courtyard, phygitals, beezie (nessuna classifica).
  voci: (
    | { piattaforma: Piattaforma; stato: 'disponibile'; tariffa: { validoDal: string; fonte: string };
        costo: { spedizioneEur; commissioniEur; sdoganamentoEur; dazioEur; ivaEur; totaleEur } }   // CostoRitiro di core
    | { piattaforma: Piattaforma; stato: 'tariffa_non_disponibile' }   // nessuna riga in tariffe_ritiro: nessun numero
  )[];
}
```

**Prezzo per piattaforma** (`prezzoDiRiferimento` di core): l'ultima vendita on-chain se non più vecchia di 90 giorni,
altrimenti il valore dichiarato dalla piattaforma (`fonte` lo dice sempre); per piattaforma vale il più recente.
**Limite dei dati:** l'indicizzatore non legge gli annunci in vendita, quindi non esiste un prezzo di listino per
piattaforma; inoltre registra vendite e passaggi solo nelle transazioni dei wallet seguiti da qualche utente. Il
confronto e il relativo avviso usano solo vendite on-chain note e valori dichiarati, e lo stesso slab compare su più
piattaforme solo se è stato spostato (stesso certificato).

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

### Avvisi di carte e pack seguiti (Pro)

Terzo Cron Trigger ogni 15 minuti sfasato di 7 (`7,22,37,52 * * * *`, `CRON_SEGUITI`), separato dai limiti perché
ogni invocazione ha i propri 10 ms di CPU e 50 richieste esterne (`worker/src/servizi/avvisi-seguiti.ts`). Gli eventi
si ricavano dalle righe già scritte dall'indicizzatore; nessuna lettura on-chain nel Worker.

| Evento | Rilevamento | Indicatore (idempotenza) |
| --- | --- | --- |
| Carta seguita: cambio di proprietario, vendita, rivendita alla piattaforma, ritiro | nuove righe di `passaggi_carta` con id oltre `carte_seguite.ultimo_passaggio_visto` (alla scelta di seguire: l'ultimo passaggio esistente) | `ultimo_passaggio_visto` = id dell'ultimo passaggio |
| Pack seguito: nuova versione delle regole | versione attuale di `regole_pack` diversa da `pack_seguiti.ultima_versione_vista`; avviso solo se `cambiRegole` trova cambi di prezzo, percentuale o finestra di buyback, distribuzione | `ultima_versione_vista` = id della versione attuale (anche senza avviso) |
| Differenza di prezzo tra piattaforme oltre la soglia | `differenzaPrezzi` di core sulle carte con lo stesso grader e certificato, 25 carte seguite per giro a rotazione | `differenza_avvisata` = 1; torna 0 quando la differenza scende sotto la soglia o la soglia cambia |

- **Un messaggio per utente e per giro** con tutti i suoi eventi (al massimo 20 righe, poi "Altri aggiornamenti: N").
- **Canali:** email (Resend) se `consenso_email`, push a tutte le iscrizioni se `consenso_push`; entrambi se attivi.
  Senza consenso su alcun canale, o per un utente non Pro, l'evento si consuma senza invio: un consenso dato più tardi
  non porta avvisi vecchi.
- **Mai due volte:** gli indicatori si spostano con un compare-and-swap (`UPDATE … FROM json_each … WHERE indicatore = vecchio
  RETURNING`) *prima* dell'invio, e parte solo ciò che questo giro ha segnato; se nessun canale riesce la segnatura si
  annulla e l'evento riparte al giro dopo. L'email ha in più `Idempotency-Key: seguiti-<sha256 di utente ed eventi>`.
- **Limiti per giro:** 100 righe di eventi di carte e 100 di pack (il resto al giro dopo), 25 carte per le differenze,
  30 richieste esterne (email + una per iscrizione push): gli utenti oltre il budget restano in coda, in un ordine che
  ruota a ogni quarto d'ora. Circa 8 query D1 per giro.
- **Testi** (`worker/src/servizi/testi-seguiti.ts`, italiano e inglese): descrivono il fatto, vecchio → nuovo, mai un
  invito ad acquistare; nessun indirizzo di wallet; motivo dell'email e Telefono Verde Nazionale dell'ISS in fondo.
  Esempi: "Charizard: venduta su Courtyard per 120,00 USDC il 13 dic 2026."; "Pack base (Courtyard): nuova versione
  delle regole letta il 14 dic 2026. Prezzo: 25,00 USDC → 30,00 USDC; Percentuale di buyback: 85% → 80%."; "Mew:
  differenza di prezzo tra piattaforme del 30% (la tua soglia è 25%). Collector Crypt 130,00 USDC (valore dichiarato),
  Courtyard 100,00 USDC (valore dichiarato)."
- **Push:** `{ "titolo": "Carte e pack seguiti", "testo": "<prima riga> Altri aggiornamenti: N.", "url": "<APP_URL>/app/seguiti", "tag": "seguiti" }`.
  Il link di email e push porta a `/app/seguiti` (pagina dell'app con carte e pack seguiti e impostazioni degli avvisi).
- **Log:** `avvisi_seguiti_completati` con `{ eventi, avvisati, senzaConsenso, nonPro, rinviati, errori }`; mai email o indirizzi.
- **Limite dei dati:** un passaggio di una carta seguita si vede solo se l'indicizzatore lo ha registrato, cioè se una
  delle due parti è un wallet seguito da qualche utente (vedi [INDICIZZATORE.md](INDICIZZATORE.md#limiti-noti)).

## API interna dell'indicizzatore (`/api/interno/indicizzatore`)

Per l'indicizzatore su GitHub Actions, che implementa `RepositoryIndicizzatore` (`indexer/src/repository/tipi.ts`)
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
| `POST /stati` | `aggiornaStati` | `{ stati: StatoIndirizzo[] }` | `{ aggiornati }` (solo righe esistenti) |
| `POST /piani` | `pianiMigliori` | `{ indirizzi: { chain, indirizzo }[] }` | `{ piani: ('pro' \| 'free' \| null)[] }` nello stesso ordine |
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
| `POST /carte` | `aggiornaCarte` | `{ carte: { id, dati: DatiCarta, ora }[] }` (`metadati` al massimo 20.000 caratteri) | `{ aggiornate }` |
| `POST /avvisi` | (`chiamaAvvisi`) | `{}` | `{ limiti, avvisati, senzaConsenso, errori }` |

Note per il client HTTP: stati, piani e carte di un'esecuzione si inviano tutti insieme alla fine, non voce per voce
(limite di 100.000 richieste al giorno del piano Free, vedi [INDICIZZATORE.md](INDICIZZATORE.md)); mandare in lotti da 500 (D1 accetta al massimo 100 parametri per istruzione, qui ogni lotto
è un solo parametro JSON); su `5xx` o errore di rete ritentare (le scritture sono idempotenti), mai su `4xx`;
`POST /avvisi` una sola volta.

# Parte 2 · Funzioni (`/api/funzioni/<nome>`)

Percorsi relativi a `/api/funzioni/` (webhook Stripe: `/api/stripe-webhook`). L'app li chiama con `fetch` sulla stessa
origine e il cookie di sessione.

## Regole comuni

- **Formato:** richieste e risposte in JSON (`Content-Type: application/json`). Corpo massimo 10 kB, salvo dove indicato.
- **Stessa origine:** niente CORS; le scritture con un `Origin` diverso da `APP_URL` rispondono `403`.
- **Autenticazione:**
  - *utente*: cookie di sessione di Better Auth (parte 1, «Sessione»).
  - *anonima*: nessuna sessione; limite per IP (HMAC).
  - *server*: solo dal Worker stesso (Cron Trigger) o dall'indicizzatore con `INDICIZZATORE_TOKEN`.
  - *Stripe*: firma `Stripe-Signature`.
- **Metodi:** un metodo non previsto risponde `405` con codice `input_non_valido`.
- **Errori:** sempre `{ "errore": { "codice": "…", "messaggio": "…" } }`; `messaggio` è facoltativo, in italiano e
  senza dettagli interni. L'app traduce il `codice`.

| Codice | HTTP | Significato |
| --- | --- | --- |
| `non_autenticato` | 401 | Sessione assente o non valida |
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

Sul Worker solo `POST` con `{ "grader": "PSA", "numero": "…" }`.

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

Senza sessione. Verifica di `Stripe-Signature`: HMAC-SHA256 di `${t}.${corpo}` con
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

### Avvisi (server)

Non è una rotta pubblica: lo esegue il Worker con il Cron Trigger ogni 15 minuti e con
`POST /api/interno/indicizzatore/avvisi` (parte 1, «Avvisi»).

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

### `POST push-prova` (utente)

Invia una notifica di prova a tutte le iscrizioni push dell'utente (non richiede `consenso_push`: la chiede l'utente).

Risposta `200`: `{ "inviate": 1, "scadute": 0 }` (le scadute vengono eliminate). Limite: 5 all'ora per utente.
Errori: `non_autenticato`, `non_trovato` (nessuna iscrizione), `troppe_richieste`, `servizio_non_configurato` (chiavi VAPID mancanti).

## Account (GDPR)

### `POST account-elimina` (utente)

Cancellazione completa: annulla subito l'eventuale abbonamento Stripe (`DELETE /v1/subscriptions/<id>`; un 404 è
considerato già annullato), poi elimina l'utente da D1. Le tabelle degli utenti, sessioni comprese, hanno
`ON DELETE CASCADE`. Se l'annullamento su Stripe fallisce, l'account **non** viene eliminato (risposta `500`) per
non lasciare un abbonamento che continua ad addebitare.

Risposta `200`: `{ "ok": true }`. Errori: `non_autenticato`, `servizio_non_configurato` (abbonamento attivo ma
Stripe non configurato), `errore_interno`.

L'esportazione dei dati è `GET /api/dati/esportazione` (parte 1, «Dati»).

## Variabili e struttura del codice

Variabili e segreti del Worker: [CONFIGURAZIONE.md](CONFIGURAZIONE.md#worker-cloudflare).

- `supabase/functions/<nome>/gestore.ts`: logica con dipendenze iniettate (repository, fetch, orologio), testata con
  Vitest in Node (`gestore.test.ts`); il Worker la collega in `worker/src/rotte/funzioni.ts` con il repository su D1.
- `supabase/functions/_shared/`: risposte ed errori (`http.ts`), CORS, autenticazione, validazione, log, timeout,
  limite delle richieste, Stripe, email, push.

Comandi: `npx vitest run --project supabase` (test dei gestori), `npx tsc -p supabase/functions/tsconfig.json` (tipi).
