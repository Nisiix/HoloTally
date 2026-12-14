# Indicizzatore

Il pacchetto `indexer/` è l'unica parte di HoloTally che legge la blockchain e le API esterne. Scrive su Cloudflare D1 attraverso l'API interna del Worker (`/api/interno/indicizzatore`, contratto in [API.md](API.md#api-interna-dellindicizzatore-apiinternoindicizzatore)) con il token `INDICIZZATORE_TOKEN`: non ha accesso diretto al database. Gira come lavori schedulati su GitHub Actions (`.github/workflows/indicizzatore.yml`).

## Struttura

| Cartella o file | Responsabilità |
| --- | --- |
| `src/main.ts` | Avvio di un lavoro: `node src/main.ts <lavoro>` |
| `src/config.ts` | Variabili d'ambiente, con errore chiaro se mancano |
| `src/log.ts` | Log JSON su stdout: livello, lavoro, evento, conteggi, durata. Mai indirizzi, email, URL, firme o importi |
| `src/rpc/` | Client JSON-RPC Solana ed EVM: timeout, retry con attesa crescente su 429/5xx, limite di concorrenza, finestra di `eth_getLogs` adattiva, ABI minimo |
| `src/registro.ts` | Registro degli indirizzi (`indirizzi_piattaforma`) con ricerche per piattaforma, chain, ruolo e data |
| `src/decodificatori/` | Una strategia per piattaforma e chain (pattern Strategy), senza rete né database |
| `src/lettura/` | Letture di un wallet (Solana, EVM), cursori incrementali, condizioni sullo storico (buyback) |
| `src/scoperta.ts` | Minter e operatori Courtyard, claw machine Beezie, salvati nel registro con la fonte |
| `src/repository/` | Interfacce (`tipi.ts`), implementazione HTTP verso il Worker (`http.ts`) e implementazione in memoria per i test |
| `src/lavori/` | I lavori schedulati |
| `src/anteprima.ts` | Lettura limitata senza scritture, usata dall'Edge Function `anteprima` |
| `src/http.ts` | Richieste verso API pubbliche e verso il Worker con User-Agent `HoloTallyBot/0.1`, timeout e nuovi tentativi |
| `test/` | Test Vitest; `test/fixtures/` contiene risposte **sintetiche** (vedi il README della cartella) |

Compatibili con Deno (solo `fetch`, `@holotally/core`, `@noble/hashes`, `@scure/base` e import relativi): `src/rpc/`, `src/decodificatori/`, `src/lettura/`, `src/registro.ts`, `src/carte-rif.ts`, `src/anteprima.ts`. L'Edge Function deve risolvere `@holotally/core`, `@noble/hashes` e `@scure/base` (workspace npm o mappa degli import). Verificato con `deno check` e con un'esecuzione di prova su un nodo finto.

## Lavori

| Lavoro | Quando (UTC) | Cosa fa |
| --- | --- | --- |
| `indicizza` | ogni 5 minuti | Legge gli indirizzi di `stato_indicizzatore` con `prossima_lettura <= adesso`, scrive i movimenti, aggiorna il cursore e pianifica la lettura successiva. Alla fine chiama gli avvisi del Worker |
| `cambi` | 16:15 | Cambio euro/dollaro BCE da Frankfurter in `cambi_eur` (serie storica al primo avvio o dopo un buco) |
| `controllo` | 06:00 | Confronta gli acquisti indicizzati del giorno precedente con i totali DefiLlama, in `controlli_totali` |
| `carte` | 03:00 | Metadati delle carte (grader, voto, certificato, valore dichiarato) in `carte` |
| `regole` | 04:00 | Pagine pubbliche dei pack (solo `sorgenti_regole.attiva = true`) in `regole_pack`, nuova riga solo se l'hash cambia |

### indicizza

1. Carica il registro e scopre nuovi indirizzi: `listMinterRoleMembers()` e `listTrustedOperatorRoleMembers()` sul registro Courtyard; eventi `ClawMachineCreated` sulla factory Beezie (cursore in `impostazioni.indicizzatore_scoperta_claw_beezie`). Le letture su Base non superano il blocco coperto dalla scoperta, così nessun `Played` va perso.
2. Prende al massimo 200 indirizzi in scadenza sulle chain configurate e li legge con 3 letture in parallelo. Dopo circa 4 minuti non ne avvia altri: restano in coda per l'esecuzione successiva.
3. **Solana:** firme del wallet e dei suoi conti USDC (i pagamenti in entrata toccano solo il conto token). Cursore JSON per conto: firma più recente letta, firma più vecchia raggiunta, storico completo sì/no. Lo storico si legge 5 pagine da 1000 firme per esecuzione.
4. **EVM:** dal blocco del cursore fino alla testa meno le conferme (64 Polygon, 20 Base), al massimo 2 milioni di blocchi per esecuzione. Il cursore è l'ultimo blocco letto.
5. Applica le condizioni sullo storico (buyback solo se il wallet ha comprato pack sulla piattaforma) e scrive con upsert su `(chain, tx, indice_evento, wallet)`: rileggere non duplica. Insieme ai movimenti crea le righe minime di `carte` e i `passaggi_carta`.
6. Prossima lettura: 1 minuto se lo storico non è completo; altrimenti 60 minuti (Free) o 5 (Pro) secondo il piano migliore tra gli utenti che seguono l'indirizzo (`REGOLE_PIANO`, stesse regole di `piano_di`); 24 ore se nessuno lo segue.
7. Errori: `errori_consecutivi + 1`, attesa 5, 10, 20… minuti fino a 24 ore, messaggio ripulito in `ultimo_errore`.
8. Chiama `POST <HOLOTALLY_API_URL>/api/interno/indicizzatore/avvisi` con `Authorization: Bearer <INDICIZZATORE_TOKEN>`, una sola volta; un errore viene registrato ma non fa fallire il lavoro.

### Regole di decodifica

| Piattaforma · chain | Acquisto pack | Buyback | Altro |
| --- | --- | --- | --- |
| Collector Crypt · Solana | USDC dal wallet a `raccolta` (wallet `team` esclusi) | USDC da `raccolta` al wallet, solo se il wallet ha acquisti di pack | NFT in entrata/uscita nelle transazioni con indirizzi del registro |
| Collector Crypt · Base | `Paid` / `PaidWithSignature` sui contratti `raccolta` (token di pagamento registrato) | `SoldBack` | — |
| Courtyard · Polygon | `TokenPurchasedAndMinted` sui `minter`; in alternativa USDC verso `raccolta` (mai entrambi nella stessa transazione) | `TradeExecuted` con bidder di ruolo `buyback` | Canale carta: acquisto `stimato` al prezzo del pack se noto, altrimenti 0. Altri `TradeExecuted`: vendita o acquisto sul mercato |
| Phygitals · Solana | USDC verso `raccolta` | USDC da `buyback` al wallet, solo se il wallet ha acquisti | `interno` e `commissioni` esclusi |
| Beezie · Base | `Played(user, amount)` sulle claw machine (`distributore`) | USDC da `interno`/`operatore` al wallet: **da validare, spento** (`beezieBaseBuyback`) | — |
| Beezie · Solana | — | `BuybackExecuted` del `programma` (importo netto) | — |

Importi sempre in micro-USDC interi, `token = 'USDC'`. Indirizzi EVM in minuscolo. Indice dell'evento: `logIndex` su EVM; su Solana la posizione dell'istruzione (primo livello seguito dalle sue istruzioni interne), eventi dai log da 100000 in su.

### cambi, controllo, carte, regole

- **cambi:** `https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR` ogni giorno; serie `…/v1/<da>..<a>` al primo avvio (dal 2024-01-01) o se mancano giorni. Valori fuori da 0,1-10 rifiutati.
- **controllo:** `https://api.llama.fi/summary/fees/<slug>?dataType=dailyFees`, slug in `CONFIG_CONTROLLO` (`src/lavori/controllo.ts`), insieme a soglia (10%) e modalità. L'indicizzatore legge solo i wallet seguiti, quindi la modalità predefinita `eccesso` alza l'allarme solo se l'indice supera il totale della piattaforma (segno di un errore di decodifica). `bidirezionale` ha senso solo se un giorno si indicizzano i flussi dell'intera piattaforma.
- **carte:** Courtyard `tokenURI` (URI `https://` o `data:`; `ipfs://` non supportato) e impronta `Graded Pokemon TCG | PSA <numero> | <carta> | PSA <voto>`; Solana metodo DAS `getAsset` (se il provider non lo offre, avviso una volta e si riprova il giorno dopo). Le carte Base sono segnate come non supportate e riprovate dopo 30 giorni.
- **regole:** robots.txt rispettato (se non leggibile, salvo 404, la pagina non si legge), una pagina ogni 10 secondi, al massimo una lettura ogni 20 ore per pagina. Hash SHA-256 della parte significativa (testo di `<main>` o `<body>` senza script e stili). Esiste solo un parser generico (titolo e primo prezzo in dollari): **i parser specifici per piattaforma vanno scritti in Fase 3**, dopo la verifica dei termini d'uso, in `src/regole/parser.ts`.

## Scritture attraverso il Worker

`RepositoryHttp` (`src/repository/http.ts`) implementa ogni metodo di `RepositoryIndicizzatore` con una rotta di
`/api/interno/indicizzatore`:

- `Authorization: Bearer <INDICIZZATORE_TOKEN>` e corpi JSON con i nomi camelCase di `tipi.ts`.
- **Lotti** entro i limiti del server: al massimo 500 voci per chiamata (cambi 1000, controlli 100) e un corpo di
  256 kB (1 MB per i movimenti); un elenco vuoto non fa chiamate. `statiDaLeggere` e `carteDaAggiornare` chiedono al
  massimo 500 righe.
- **Tentativi:** timeout di 30 secondi; su 429, 5xx o errore di rete fino a 4 tentativi con attesa di 1, 2, 4 secondi
  (le scritture del Worker sono idempotenti). Mai su 4xx, né su `503 servizio_non_configurato` (token assente sul
  Worker). `POST /avvisi` una sola volta.
- **Errori:** `ErroreApiIndicizzatore` con operazione, stato e codice dell'API (es. `salva_movimenti: HTTP 400
  input_non_valido Campo "tx" non valido.`); 401/403 indicano di controllare `INDICIZZATORE_TOKEN`. Mai URL, token o
  indirizzi nei messaggi.
- `haAcquistiPack` ricorda per l'esecuzione le coppie wallet-piattaforma con acquisti (un acquisto salvato non sparisce).

### Richieste al giorno (piano Workers Free: 100.000)

Ogni chiamata dell'indicizzatore è una richiesta al Worker. Stima con la frequenza attuale (`indicizza` ogni 5 minuti,
288 esecuzioni al giorno):

| Voce | Richieste |
| --- | --- |
| Fisse per esecuzione di `indicizza`: registro, stati da leggere, impostazione della scoperta claw (lettura e scrittura), avvisi | 5 → **~1.450 al giorno** |
| Per ogni lettura di un indirizzo: stato, piano (a storico completo), movimenti solo se ce ne sono | ~2 |
| Indirizzo Free (una lettura ogni 60 minuti) | ~50 al giorno; un wallet EVM ha 2 indirizzi (Polygon e Base) → ~100 |
| Indirizzo Pro (una lettura ogni 5 minuti) | ~580 al giorno; wallet EVM → ~1.150 |
| Indirizzo senza utenti (una lettura al giorno) | ~2 al giorno |
| Primo caricamento dello storico (una lettura per esecuzione finché non è completo) | ~2 per esecuzione |
| `cambi`, `controllo`, `carte` (fino a 200 carte), `regole` | ~250 al giorno in tutto |

Con pochi utenti l'indicizzatore resta sotto le **2.000-5.000 richieste al giorno**. Il tetto teorico (200 indirizzi
in coda a ogni esecuzione, ~3 richieste ciascuno) sarebbe ~170.000 al giorno, oltre il limite: il rischio cresce con
i wallet Pro (circa 40 wallet EVM Pro valgono già ~46.000 richieste al giorno). Le rotte `/stati` e `/piani` del Worker
accettano già lotti fino a 500: raccogliere stati e piani di un'esecuzione in una sola chiamata porterebbe il costo a
poche richieste per esecuzione, indipendentemente dal numero di indirizzi.

## Avvio in locale

```bash
npm install                                  # dalla radice
cp .env.example .env                         # e compilare HOLOTALLY_API_URL, INDICIZZATORE_TOKEN e *_RPC_URL
set -a && . ./.env && set +a
node indexer/src/main.ts indicizza           # oppure cambi, controllo, carte, regole
npx vitest run --project indexer             # test dell'indicizzatore
npx tsc -p indexer/tsconfig.json             # controllo dei tipi
npm test                                     # intera suite, dopo ogni modifica
```

Codici di uscita: 0 riuscito, 1 fallito (dettagli nel log), 2 lavoro sconosciuto. Le chain senza URL RPC vengono saltate con un avviso. Contro il Worker locale (`npx wrangler dev` in `worker/`) si usa `HOLOTALLY_API_URL=http://localhost:8787`: `http` è accettato solo per `localhost` e `127.0.0.1`, perché il token viaggia nell'intestazione.

## Aggiungere un indirizzo

Gli indirizzi stanno **solo** in `indirizzi_piattaforma`, mai nel codice. Nuova migrazione D1 in `worker/migrations/` (o `npx wrangler d1 execute holotally --remote`) con piattaforma, chain, indirizzo (EVM in minuscolo), ruolo, `valido_da`/`valido_a` se l'indirizzo cambia nel tempo e una `fonte` verificabile. I decodificatori lo usano alla lettura successiva; per rileggere lo storico di un wallet si azzerano `ultimo_cursore` e `storico_completo` in `stato_indicizzatore` (le scritture sono idempotenti).

## Aggiungere un decodificatore

1. Fixture in `indexer/test/fixtures/` (transazioni reali da Fase 0 in poi) e test **prima** del codice, compreso il test di non duplicazione (stesso input due volte → stesse chiavi, scrittura idempotente).
2. Nuovo file in `src/decodificatori/` che implementa `DecodificatoreSolana` (`decodifica(tx, ctx)`) o `DecodificatoreEvm` (`filtri(ctx)` e `decodifica(log, ctx)`). Indirizzi solo da `ctx.registro`, controllando la data della transazione; casi dubbi segnalati con `ctx.opzioni.segnala`.
3. Aggiungerlo a `DECODIFICATORI_SOLANA` o `DECODIFICATORI_EVM` in `src/decodificatori/index.ts`: viene usato solo se il registro ha indirizzi di quella piattaforma sulla chain.
4. Eseguire l'intera suite e aggiornare questa pagina.

## Limiti noti

- **Fixture sintetiche:** nessun decodificatore è ancora stato provato su transazioni reali (nodi non raggiungibili nell'ambiente di sviluppo).
- **Storico EVM:** `bloccoIniziale` è 0 per Polygon e Base (`src/lettura/parametri.ts`); con provider che limitano molto `eth_getLogs` il primo caricamento richiede molte esecuzioni.
- **Minter Courtyard storici:** `listMinterRoleMembers()` dà solo i minter attuali; quelli rimossi prima del primo avvio vanno aggiunti a mano al registro.
- **Buyback scartati:** se l'acquisto di pack compare dopo il buyback (ad esempio pagato con carta), il buyback scartato non viene rivalutato.
- **Pagamenti con carta Courtyard:** importo 0 stimato finché non si collega il prezzo del pack al contratto (TODO in `courtyard-polygon.ts`, Fase 3). Collector Crypt ricarica a blocchi con carta: non attribuibile, ignorato.
- **NFT Solana:** attribuiti a Collector Crypt solo nelle transazioni che coinvolgono indirizzi del registro.
- **Base:** USDC su Base non è nel registro iniziale; finché manca come `token_pagamento`, gli acquisti `Paid` di Collector Crypt sono scartati (e segnalati) e il buyback Beezie non ha token da leggere.
- **Regole che tornano a una versione vecchia:** con la chiave univoca `(piattaforma, pack_slug, hash)` la riga vecchia viene aggiornata (nuova `letto_il`) invece di crearne una nuova.
- GitHub Actions può ritardare o saltare esecuzioni schedulate nei momenti di carico.

## Da verificare in Fase 0

1. Ogni indirizzo del registro su 3-5 wallet reali per piattaforma; aggiungere USDC su Base (`token_pagamento` per Collector Crypt e Beezie) e i minter/operatori Courtyard storici.
2. Firma completa di `PaidWithSignature`; token e decimali di `SoldBack` e `Played`.
3. `TradeExecuted`: chi paga `feeAccrued` (oggi si registra l'importo lordo).
4. Beezie Solana: layout di `BuybackExecuted` (utente, nft, lordo, netto, commissione) e se è emesso con `emit_cpi!` (istruzione interna) o `emit!` (log): sono supportati entrambi.
5. Beezie Base: ricostruzione del buyback tramite BidRouter, poi attivare `beezieBaseBuyback`.
6. Attributi DAS delle carte Solana (grader, voto, "Insured Value", certificato) e posizione dell'impronta nei metadati Courtyard.
7. Provider RPC: limite di blocchi di `eth_getLogs`, supporto di `getAsset` (DAS), velocità con 3 letture parallele; poi fissare `bloccoIniziale` per chain.
8. DefiLlama: `dailyFees` o `dailyRevenue` per ciascuno slug, e se i totali includono i buyback.
9. Sostituire le fixture sintetiche con transazioni reali (vedi `indexer/test/fixtures/README.md`).
