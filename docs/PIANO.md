# Piano

Cinque fasi, circa 19 settimane in tutto (stime). Due verifiche bloccano l'avanzamento: dati corretti prima di costruire, parere legale prima di aprire al pubblico. Versione completa e aggiornata: [piano su Claude](https://claude.ai/artifact/HWK3LEH2MVydG6NEvjPTt5).

## Stato al 14/12/2026

Il codice di tutte le fasi (F1–F8) è scritto e testato, con il Pro spento (`pro_attivo = false`). Restano bloccanti la **verifica dei dati della Fase 0** (decodificatori provati solo su transazioni sintetiche, registro con `verificato = false`) e il **parere legale** prima del lancio pubblico. Per la Fase 3 mancano i parser specifici delle pagine delle regole e le tariffe di ritiro reali.

## Fasi

| Fase | Contenuto | Durata stimata |
| --- | --- | --- |
| 0 · Validazione dati | Acquisti, buyback e trasferimenti di 3-5 wallet reali per piattaforma, letti direttamente. Registro degli indirizzi, decodificatori, test con transazioni salvate | 2 settimane |
| **Verifica** | Totali ricostruiti uguali allo storico della piattaforma su 5 wallet reali | |
| 1 · Spese e limiti (F1) | Landing page, accesso con email o Google, collegamento dei wallet; Collector Crypt e Courtyard. Limiti e avvisi email e push, quattro stili scelti (Registro chiaro), sezione Guida, beta chiusa | 6 settimane |
| **Verifica** | Parere legale ricevuto e beta chiusa conclusa, prima del lancio pubblico | |
| 2 · Storia dello slab, portfolio e prezzi (F2, F5, F6) | Phygitals e Beezie aggiunti a F1; pagina per carta con passaggi di mano e prezzi; ricerca per certificato con l'API PSA; portfolio multi-chain e prezzi tra piattaforme. Attivazione del piano Pro alla fine della fase | 5 settimane |
| 3 · Archivio delle regole e costo atteso (F3, F7) | Lettura giornaliera delle pagine dei pack, versioni datate e differenze; costo atteso dalle distribuzioni salvate; attivata dopo la verifica dei termini d'uso | 3 settimane |
| 4 · Livello italiano e report fiscale (F4, F8) | Costo finale di ritiro in Italia per piattaforma (spedizione, dazi, IVA); report fiscale annuale (Pro) con export importabile da Koinly | 3 settimane |

L'ordine è sequenziale; con più agenti le fasi 3 e 4 si possono anticipare, perché non usano i dati della fase 2.

## Fase 0 in dettaglio

1. Scegliere 3-5 wallet reali per piattaforma (anche propri) con acquisti, buyback e vendite noti.
2. Per ciascuno ricostruire dalla blockchain i movimenti con gli indirizzi di `DATI-ONCHAIN.md`.
3. Confrontare i totali con lo storico mostrato dalla piattaforma nell'account dell'utente.
4. Verificare dove ogni piattaforma mostra l'indirizzo del wallet integrato (per la Guida).
5. Verificare se Collector Crypt, Phygitals e Beezie hanno il numero di certificato nei metadati on-chain.
6. Salvare le transazioni come fixture di test, una per tipo di movimento e piattaforma.
7. Riempire il registro `indirizzi_piattaforma` con date di validità e fonte.

## Rischi

| Rischio | Effetto | Mitigazione |
| --- | --- | --- |
| Le piattaforme cambiano wallet o contratti | Spese mancanti senza che nessuno se ne accorga | Registro degli indirizzi con date; allarme quando i totali si scostano da DefiLlama |
| Il prodotto viene letto come pubblicità del gioco | Sanzioni AGCOM | Nessun link, affiliazione o classifica; parere di un legale prima del lancio; seguire la consultazione AGCOM sulle linee guida, aperta a ottobre 2026 |
| Crescono i pagamenti con carta | Spesa sottostimata | Stima per estrazione, sempre etichettata; quota stimata mostrata nel riepilogo |
| Varible o SlabClaw aggiungono le spese personali | Meno differenza | Puntare su limiti, avvisi, guida e livello italiano |
| Costi dei provider RPC | Spese superiori al previsto | Letture incrementali, cache, storico recuperato una volta sola |
| Termini d'uso delle pagine lette per F3 | Blocco o contestazione | Frequenza bassa, rispetto di robots.txt, verifica dei termini |
| Valore delle carte fissato dalla piattaforma | Risultato netto troppo ottimista | Etichetta chiara e, accanto, l'ultima vendita on-chain |

## Concorrenti noti

- **SlabClaw**: prezzi tra piattaforme, arbitraggio e portfolio multi-chain, solo carte Pokémon vintage.
- **Varible (Rarible)**: statistiche di mercato, spesa aggregata dei giocatori, valutazione di un wallet ("vault"), nessun riepilogo personale con limiti.
- **Blockworks, Messari, DefiLlama**: analisi aggregate delle piattaforme, non personali.
