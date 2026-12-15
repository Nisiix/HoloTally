# Architettura

Tutto gira su Cloudflare (piano Workers gratuito): un solo Worker `holotally` serve il sito statico e l'API `/api` sullo stesso dominio, con il database D1. L'indicizzatore gira su GitHub Actions e scrive attraverso l'API interna del Worker. Decisioni in [DECISIONI.md](DECISIONI.md).

L'indicizzatore è l'unica parte che interroga la blockchain; l'app legge solo il database, quindi resta veloce anche con molti wallet. Se una piattaforma cambia indirizzi, si aggiorna il registro e nient'altro.

## Cartelle

| Cartella | Componente | Note |
| --- | --- | --- |
| `packages/core` | Dominio condiviso | Tipi, regole di calcolo, periodi dei limiti (fuso Europe/Rome), piani, firme, costo atteso, ritiro, CSV. Usato da tutte le altre parti |
| `worker/migrations` | Database D1 | Unica fonte dello schema: tabelle SQLite, trigger dei piani, registro degli indirizzi, tabelle di Better Auth |
| `worker/src/dati` | Accesso ai dati | Ogni funzione riceve l'utente autenticato e filtra per `utente`: sostituisce la RLS. Test di isolamento in `worker/test` |
| `worker/src` | Worker HTTP | Sito statico e API `/api`: accesso Better Auth (`auth/`), rotte (`rotte/`: dati, funzioni, API interna dell'indicizzatore), push, avvisi a lotti (Cron Trigger). Guida in [worker/README.md](../worker/README.md), rotte in [API.md](API.md) |
| `supabase/functions` | Gestori delle funzioni | `<nome>/gestore.ts` (logica pura con dipendenze iniettate, nata per le Edge Functions) e `_shared/` comune, riusati dal Worker in `worker/src/rotte/funzioni.ts` |
| `indexer` | Indicizzatore e lavori schedulati | Decodificatori per piattaforma, repository HTTP verso il Worker, lavori. Dettagli in [INDICIZZATORE.md](INDICIZZATORE.md) |
| `app` | App | Pagine pubbliche pre-generate, area `/app` riservata, Guida. Dettagli in `app/README.md` |
| `.github/workflows` | Automazioni | CI (`ci.yml`), pubblicazione su Cloudflare (`cloudflare.yml`), indicizzatore schedulato (`indicizzatore.yml`) |

## Componenti

```mermaid
flowchart TD
  BC[Blockchain<br/>Solana, Polygon, Base] --> IDX
  API[API pubbliche<br/>PSA, Phygitals, DefiLlama] --> IDX
  PG[Pagine delle piattaforme<br/>regole e tariffe di ritiro] --> LR
  IDX[Indicizzatore su GitHub Actions<br/>riparte dall'ultimo blocco letto<br/>registro degli indirizzi con date] -->|API interna, a lotti| W
  LR[Lettore regole<br/>salva le pagine, versione nuova se cambiano] -->|API interna| W
  W[Worker Cloudflare holotally<br/>sito statico + API /api<br/>Better Auth, avvisi con Cron Trigger] <--> DB
  DB[(D1<br/>movimenti, carte, wallet, limiti, regole)]
  W <-->|stessa origine, cookie di sessione| APP
  APP[App Vue 3 + Ionic + Capacitor<br/>web, PWA, mobile<br/>sezione Guida]
```

| Componente | Responsabilità | Dove gira |
| --- | --- | --- |
| Indicizzatore | Legge i movimenti per indirizzo, li decodifica (acquisto, buyback, vendita, trasferimento, ritiro) e li scrive normalizzati attraverso l'API interna del Worker. Riparte dall'ultimo blocco letto per ogni wallet | GitHub Actions, ogni 5 minuti |
| Registro indirizzi | Wallet e contratti delle piattaforme con ruolo e date di validità | Tabella `indirizzi_piattaforma` di D1 |
| Lettore regole | Salva ogni giorno le pagine pubbliche dei pack e le tariffe di ritiro; nuova versione solo se l'hash cambia | GitHub Actions, una volta al giorno |
| Controllo giornaliero | Confronta i totali per piattaforma con quelli di DefiLlama; allarme se lo scarto supera una soglia | GitHub Actions, una volta al giorno |
| API e avvisi | Accesso, dati dell'utente, verifica delle firme dei wallet, limiti, invio di email e notifiche push, webhook Stripe | Worker Cloudflare (Cron Trigger per gli avvisi) |
| App | Interfaccia web, PWA e mobile; legge solo tramite l'API del Worker, mai il database | File statici serviti dal Worker; Capacitor per il mobile |

## Modello dati

| Tabella | Contenuto | Note |
| --- | --- | --- |
| `movimenti` | Transazione, chain, data, wallet, piattaforma, tipo (acquisto pack, buyback, vendita, acquisto sul mercato, trasferimento, ritiro), importo in USDC, token, flag `stimato` | Chiave univoca: transazione + indice dell'evento, così le riletture non duplicano |
| `indirizzi_piattaforma` | Piattaforma, chain, indirizzo, ruolo (raccolta, buyback, distributore, registro, team), valido da / a, fonte | Registro versionato: alimenta i decodificatori |
| `carte` | Piattaforma, contratto o mint, token, grader, voto, numero di certificato, nome, valore dichiarato | Il certificato collega la stessa carta tra piattaforme |
| `wallet_utente` | Utente, chain, indirizzo, etichetta, stato (verificato con firma o sola lettura) | Solo indirizzi pubblici, mai chiavi |
| `limiti` | Utente, periodo, importo, canale di avviso, ultimo avviso inviato | Base degli avvisi di F1 |
| `regole_pack` | Piattaforma, pack, data di lettura, prezzo, distribuzione, buyback, hash della pagina | Nuova riga solo quando l'hash cambia |
| `tariffe_ritiro` | Piattaforma, paese, spedizione, commissioni, data | Base del calcolatore di F4 |
| `carte_seguite`, `pack_seguiti` | Utente, carta o pack seguito, soglia della differenza di prezzo, indicatori dell'ultimo evento notificato | Avvisi Pro (Cron Trigger dedicato); mai lo stesso evento due volte |
| `carte_ritiro` | Utente, carta indicizzata o etichetta, valore in euro | Carte salvate per il calcolatore di F4 (Pro) |
| `abbonamenti` | Utente, piano, stato, scadenza, cliente Stripe | Aggiornata dai webhook Stripe |
| `account_test` | Utente, `pro_forzato` (interruttore "Pro di prova") | Solo account del manutentore, inseriti a mano in D1; con `pro_forzato` la vista `piano_utenti` dà `pro` a quell'account |
| `stato_indicizzatore` | Wallet, chain, ultimo blocco o firma letta | Per le letture incrementali |

D1 non ha la sicurezza a livello di riga: la applica `worker/src/dati`, dove ogni funzione riceve l'utente autenticato e filtra per lui. Ogni utente legge solo i propri wallet, limiti, abbonamenti e i movimenti dei wallet collegati (test di isolamento in `worker/test/isolamento.test.ts`). `movimenti` e `carte` sono dati pubblici condivisi tra utenti che seguono lo stesso indirizzo.

## Flussi principali

1. **Collegamento di un wallet:** l'app chiede un messaggio con nonce all'API, il wallet lo firma, l'API verifica la firma (ed25519 per Solana, EIP-191 per Ethereum) e salva il wallet come verificato. In sola lettura: validazione del formato e salvataggio.
2. **Primo caricamento di un wallet:** l'indirizzo entra in coda; l'indicizzatore recupera lo storico una sola volta, poi passa alle letture incrementali.
3. **Avviso di limite:** dopo ogni lettura, per ogni limite attivo si confronta la spesa del periodo; se supera la soglia e non è già stato avvisato nel periodo, parte l'avviso sul canale scelto.
4. **Abbonamento Pro:** checkout Stripe dal sito → webhook → tabella `abbonamenti` → l'app sblocca le funzioni Pro.

## Design pattern

- **Repository** per l'accesso ai dati: i decodificatori non conoscono il database, i gestori delle funzioni vedono solo interfacce (implementate su D1 in `worker/src/dati/repository.ts`), l'indicizzatore scrive tramite HTTP.
- **Strategy** per i decodificatori: uno per piattaforma e chain, stessa interfaccia, scelto dal registro degli indirizzi.
- **Idempotenza** sulle scritture dei movimenti (chiave transazione + indice evento).
