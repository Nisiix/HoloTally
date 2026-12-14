# Architettura

> **Migrazione in corso (14/12/2026):** il backend passa da Supabase a Cloudflare (Worker unico con API `/api`, database D1, accesso con Better Auth). La cartella `worker/` contiene la nuova versione; `supabase/` resta in uso finché la migrazione non è pubblicata. Decisioni in [DECISIONI.md](DECISIONI.md).

L'indicizzatore è l'unica parte che interroga la blockchain; l'app legge solo il database, quindi resta veloce anche con molti wallet. Se una piattaforma cambia indirizzi, si aggiorna il registro e nient'altro.

## Cartelle

| Cartella | Componente | Note |
| --- | --- | --- |
| `packages/core` | Dominio condiviso | Tipi, regole di calcolo, periodi dei limiti (fuso Europe/Rome), piani, firme, costo atteso, ritiro, CSV. Usato da tutte le altre parti |
| `worker/migrations` | Database D1 (nuovo) | Schema SQLite, trigger dei piani, registro degli indirizzi, tabelle di Better Auth |
| `worker/src/dati` | Accesso ai dati (nuovo) | Ogni funzione riceve l'utente autenticato e filtra per `utente`: sostituisce la RLS. Test di isolamento in `worker/test` |
| `worker/src` | Worker HTTP (nuovo) | Sito statico e API `/api` sullo stesso dominio: accesso Better Auth (`auth/`), rotte (`rotte/`: dati, funzioni con i gestori di `supabase/functions`, API interna dell'indicizzatore), push, avvisi a lotti (Cron Trigger). Guida in [worker/README.md](../worker/README.md), rotte in [API.md](API.md) |
| `supabase/migrations` | Database | Schema, trigger dei piani, RLS e permessi per colonna, registro degli indirizzi |
| `supabase/functions` | API e avvisi | `<nome>/index.ts` (Deno) + `<nome>/gestore.ts` (logica pura testata), `_shared/` comune. Dettagli in [API.md](API.md) |
| `indexer` | Indicizzatore e lavori schedulati | Decodificatori per piattaforma, repository, lavori. Dettagli in [INDICIZZATORE.md](INDICIZZATORE.md) |
| `app` | App | Pagine pubbliche pre-generate, area `/app` riservata, Guida. Dettagli in `app/README.md` |
| `.github/workflows` | Automazioni | CI, indicizzatore schedulato, pubblicazione su Supabase |

## Componenti

```mermaid
flowchart TD
  BC[Blockchain<br/>Solana, Polygon, Base] --> IDX
  API[API pubbliche<br/>PSA, Phygitals, DefiLlama] --> IDX
  PG[Pagine delle piattaforme<br/>regole e tariffe di ritiro] --> LR
  IDX[Indicizzatore<br/>worker schedulato, riparte dall'ultimo blocco letto<br/>registro degli indirizzi con date] --> DB
  LR[Lettore regole<br/>salva le pagine, versione nuova se cambiano] --> DB
  DB[(Supabase Postgres<br/>movimenti, carte, wallet, limiti, regole<br/>sicurezza a livello di riga)] --> FN
  FN[API e avvisi<br/>Supabase Edge Functions<br/>riepiloghi, limiti, email e push] <--> APP
  APP[App Vue 3 + Ionic + Capacitor<br/>web, PWA, mobile<br/>sezione Guida]
```

| Componente | Responsabilità | Dove gira |
| --- | --- | --- |
| Indicizzatore | Legge i movimenti per indirizzo, li decodifica (acquisto, buyback, vendita, trasferimento, ritiro) e li scrive normalizzati. Riparte dall'ultimo blocco letto per ogni wallet | Worker TypeScript schedulato (GitHub Actions o piccolo server) |
| Registro indirizzi | Wallet e contratti delle piattaforme con ruolo e date di validità | Tabella `indirizzi_piattaforma` |
| Lettore regole | Salva ogni giorno le pagine pubbliche dei pack e le tariffe di ritiro; nuova versione solo se l'hash cambia | Worker schedulato |
| Controllo giornaliero | Confronta i totali per piattaforma con quelli di DefiLlama; allarme se lo scarto supera una soglia | Worker schedulato |
| API e avvisi | Riepiloghi, verifica delle firme dei wallet, limiti, invio di email e notifiche push, webhook Stripe | Supabase Edge Functions |
| App | Interfaccia web, PWA e mobile; legge solo tramite API e Supabase con RLS | Vue 3 + Ionic + Capacitor |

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
| `abbonamenti` | Utente, piano, stato, scadenza, cliente Stripe | Aggiornata dai webhook Stripe |
| `stato_indicizzatore` | Wallet, chain, ultimo blocco o firma letta | Per le letture incrementali |

Le tabelle degli utenti hanno la sicurezza a livello di riga: ogni utente legge solo i propri wallet, limiti, abbonamenti e i movimenti dei wallet collegati. `movimenti` e `carte` sono dati pubblici condivisi tra utenti che seguono lo stesso indirizzo.

## Flussi principali

1. **Collegamento di un wallet:** l'app chiede un messaggio con nonce all'API, il wallet lo firma, l'API verifica la firma (ed25519 per Solana, EIP-191 per Ethereum) e salva il wallet come verificato. In sola lettura: validazione del formato e salvataggio.
2. **Primo caricamento di un wallet:** l'indirizzo entra in coda; l'indicizzatore recupera lo storico una sola volta, poi passa alle letture incrementali.
3. **Avviso di limite:** dopo ogni lettura, per ogni limite attivo si confronta la spesa del periodo; se supera la soglia e non è già stato avvisato nel periodo, parte l'avviso sul canale scelto.
4. **Abbonamento Pro:** checkout Stripe dal sito → webhook → tabella `abbonamenti` → l'app sblocca le funzioni Pro.

## Design pattern

- **Repository** per l'accesso ai dati, così i decodificatori non dipendono da Supabase.
- **Strategy** per i decodificatori: uno per piattaforma e chain, stessa interfaccia, scelto dal registro degli indirizzi.
- **Idempotenza** sulle scritture dei movimenti (chiave transazione + indice evento).
