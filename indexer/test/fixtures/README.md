# Fixture dei test dell'indicizzatore

**Attenzione: tutte le fixture di questa cartella sono SINTETICHE.** Nell'ambiente di sviluppo i nodi RPC pubblici non erano raggiungibili, quindi le risposte sono state costruite a mano con la **forma reale** delle API:

| File | Forma imitata |
| --- | --- |
| `solana/*.json` (tranne `firme-*`) | `getTransaction` con `encoding: jsonParsed`, `maxSupportedTransactionVersion: 0`: `transaction.message.accountKeys/instructions`, `meta.preTokenBalances/postTokenBalances`, `meta.innerInstructions`, `meta.logMessages` |
| `solana/firme-*.json` | `getSignaturesForAddress` (dalla firma più recente alla più vecchia) |
| `evm/*.json` | `eth_getLogs` (`address`, `topics`, `data`, `blockNumber`, `logIndex`, `transactionHash`, a volte `blockTimestamp`) |
| `registro.json` | Righe di `indirizzi_piattaforma` già convertite in `IndirizzoPiattaforma` |
| `indirizzi.json` | Gli indirizzi finti usati nelle fixture, per nome |

Indirizzi, firme, hash e importi sono **finti e deterministici**: un indirizzo Solana è `base58(sha256(etichetta))`, uno EVM gli ultimi 20 byte di `keccak256(etichetta)`. Nessun indirizzo reale delle piattaforme compare nelle fixture: anche nei test i decodificatori li leggono solo dal registro. I topic degli eventi sono calcolati con keccak256 dalla firma dell'evento.

## Rigenerarle

```bash
node indexer/test/fixtures/genera.ts
```

## Da fare in Fase 0

Sostituire (o affiancare) queste fixture con **transazioni reali** salvate dai nodi, per ogni decodificatore, scelte su 3-5 wallet reali per piattaforma:

1. Salvare la risposta grezza di `getTransaction` o `eth_getLogs` in un file nuovo (stessa cartella, nome che descrive il caso).
2. Aggiungere al registro di test gli indirizzi reali coinvolti, presi dalla tabella `indirizzi_piattaforma` (mai scritti nel codice).
3. Aggiornare i test con gli importi attesi verificati a mano su un explorer.
4. Togliere l'avviso "sintetiche" dalla tabella sopra per i file sostituiti.

Ipotesi delle fixture da confermare con i dati reali: firma completa di `PaidWithSignature`, token e decimali di `SoldBack` e `Played`, ordine dei campi di `BuybackExecuted` (Beezie Solana), posizione dell'impronta nei metadati Courtyard, nomi degli attributi DAS delle carte Solana.
