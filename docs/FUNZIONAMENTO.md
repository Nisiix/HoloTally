# Funzionamento

## Cosa fa

HoloTally: l'utente accede, collega i propri wallet e vede in un solo posto spese, carte e prezzi dei pack digitali su Collector Crypt, Courtyard, Phygitals e Beezie. Tutto viene dai dati pubblici della blockchain. La piattaforma è di sola lettura: non apre pack, non custodisce fondi, non consiglia acquisti.

## Funzionalità

| # | Funzionalità | Cosa vede l'utente | Dati |
| --- | --- | --- | --- |
| F1 | Spese e limiti | Per piattaforma e per mese: speso, rientrato con i buyback, valore delle carte tenute, risultato netto. Limiti con avviso. Export CSV (Pro) | Acquisti e buyback on-chain; stima per i pagamenti con carta |
| F2 | Storia dello slab | Una pagina per carta: estrazione, rivendite alla piattaforma, passaggi di mano, prezzi pagati. Ricerca per certificato dove disponibile | Trasferimenti NFT, scambi, metadati, API PSA |
| F3 | Archivio delle regole | Per ogni pack: prezzo, distribuzione dei valori, percentuale e finestra di buyback, con versioni datate e differenze | Pagine pubbliche delle piattaforme |
| F4 | Livello italiano | Costo finale per farsi spedire una carta in Italia (spedizione, dazi, IVA), confrontato tra piattaforme | Tariffe di ritiro pubblicate |
| F5 | Portfolio multi-chain | Le carte possedute su Solana, Polygon e Base in un'unica vista, con valore dichiarato e ultima vendita on-chain | Saldi NFT, metadati, vendite |
| F6 | Prezzi tra piattaforme | La stessa carta graduata su più marketplace, con le differenze di prezzo | Annunci e vendite on-chain |
| F7 | Costo atteso di una carta | Quanto costa in media ottenerla aprendo pack, sempre accanto al prezzo per comprarla. Per fascia di valore dove mancano le probabilità per carta. Nessun verdetto | Distribuzioni dei pack (F3), buyback, prezzi |
| F8 | Report fiscale (solo Pro) | Tutte le operazioni dell'anno per il commercialista, con export importabile da Koinly | Movimenti di F1 |

**Fuori dal perimetro:** verifica della casualità, classifiche dei pack, link affiliati, qualsiasi invito ad aprire pack.

## Regole di calcolo

- **Speso** = somma dei pagamenti per pack (on-chain) + stima dei pagamenti con carta (estrazioni × prezzo del pack, flag `stimato`).
- **Rientrato** = somma dei buyback ricevuti. Conta come buyback solo un pagamento dal wallet di raccolta a un wallet che ha anche comprato pack, team escluso.
- **Valore delle carte tenute** = valore dichiarato dalla piattaforma; accanto, l'ultima vendita on-chain. Sempre etichettato.
- **Risultato netto** = rientrato + valore delle carte tenute − speso. Il segno è sempre scritto, non solo colorato.
- Importi in euro al cambio del giorno dell'operazione; il valore in USDC resta disponibile.

## Piani

| Funzione | Free | Pro |
| --- | --- | --- |
| Anteprima senza accesso | 1 indirizzo, non salvato | Inclusa |
| Wallet monitorati | 2, verificati o in sola lettura | Fino a 20 |
| Riepilogo spese | Per mese, ultimi 12 mesi | Storico completo, per piattaforma e per pack |
| Limiti di spesa | 1 limite mensile complessivo | Per piattaforma, settimanali e giornalieri |
| Avvisi sui limiti | Email o notifica push | Push ed email, per ogni limite |
| Aggiornamento dei dati | Ogni ora | Ogni 5 minuti |
| Storia dello slab | Pagine delle carte e ricerca per certificato | Fino a 100 carte seguite, con avviso su cambi di proprietario e vendite |
| Archivio delle regole | Regole attuali e data dell'ultima modifica | Tutte le versioni; avviso sui cambi di prezzo, buyback e distribuzione di fino a 50 pack seguiti |
| Costo di ritiro in Italia | Calcolatore per una carta | Confronto tra piattaforme e fino a 50 carte salvate |
| Portfolio multi-chain | Sui 2 wallet | Fino a 20 wallet |
| Prezzi tra piattaforme | Consultazione | Avvisi sulle differenze di prezzo delle carte seguite, con soglia scelta (5-200%, predefinita 20%) |
| Costo atteso | Incluso | Incluso |
| Report fiscale ed export | No | CSV, Koinly, PDF annuale |

**Avvisi Pro su carte e pack seguiti:** un solo messaggio per giro (ogni 15 minuti) con tutti gli eventi, via email e/o
push secondo i consensi; mai due volte lo stesso evento. Chi torna al Free vede e toglie carte, pack e carte salvate, ma
non ne aggiunge e non riceve avvisi. La differenza di prezzo confronta la stessa carta graduata (stesso certificato) tra
piattaforme con l'ultima vendita on-chain degli ultimi 90 giorni o, in mancanza, il valore dichiarato: gli annunci in
vendita non sono indicizzati. Dettagli in [API.md](API.md#avvisi-di-carte-e-pack-seguiti-pro).

**Funzioni Pro nell'app** (`app/`, dati dalle rotte di [API.md](API.md#funzioni-pro-carte-e-pack-seguiti-costo-di-ritiro)):

- **Carte e pack seguiti** (`/app/seguiti`, voce "Seguiti" della navigazione; il link di email e push porta qui): per ogni
  carta proprietario attuale, ultima vendita on-chain, prezzo per piattaforma con la fonte sempre scritta ("Ultima vendita
  del …" o "Valore dichiarato al …"), differenza tra il prezzo più alto e il più basso e soglia dell'avviso (casella
  on/off e intero 5-200); per ogni pack la data dell'ultima modifica delle regole e il link alla sua scheda
  (`/regole#pack-<piattaforma>-<slug>`). Una nota sotto le carte spiega i limiti dei dati (niente annunci in vendita,
  confronto solo se lo slab è passato tra piattaforme) e rimanda alla Guida.
- **Segui / Non seguire più** sulla pagina di una carta e su ogni pack delle Regole, solo con l'accesso. Nel Free (o con
  il Pro non ancora attivo) al posto del pulsante compare un avviso Pro neutro con il link a `/piani`; chi seguiva già
  qualcosa vede comunque "Non seguire più" (con conferma, perché nel Free non può riaggiungerlo).
- **Costo di ritiro:** il calcolatore pubblico resta per tutti. Con il Pro, "Confronta" chiede all'API il costo sulle
  quattro piattaforme in ordine fisso (mai una classifica), con data e fonte della tariffa o "Tariffa non disponibile"
  senza numeri. Con l'accesso compare "Carte salvate" (fino a 50, nome e valore): nel Pro si aggiungono, modificano e
  confrontano; nel Free la sezione compare solo se ne restano, per eliminarle.
- **Errori:** `limite_solo_pro` mostra "Questa funzione è inclusa nel Pro"; `numero_massimo` dice il massimo del piano
  ("Hai raggiunto il massimo del tuo piano (100)…"). Elenchi ed eliminazioni funzionano in ogni piano.
- Il piano viene da `GET /piano` (già `free` se `pro_attivo` è falso): finché il Pro non è attivo tutti vedono l'avviso Pro,
  che lo dice esplicitamente.
- **Account di test** (solo per il manutentore, segnato a mano in D1, vedi `CONFIGURAZIONE.md`): nelle Impostazioni
  compare la sezione "Account di test" con l'interruttore "Pro di prova". Acceso, quell'account è Pro anche con
  `pro_attivo` falso (funzioni, limiti e avvisi del Pro, niente avviso Pro); l'app ricarica subito il piano. Gli altri
  utenti non vedono la sezione e il loro piano non cambia.

**Prezzo Pro:** 2,99 € al mese o 24,99 € all'anno (risparmio del 30%). Prova gratuita di 14 giorni senza carta.

**Regole del modello:**
- La tutela di base (riepilogo, un limite e il suo avviso) non va mai a pagamento.
- Il prezzo è fisso e non dipende da quanto l'utente spende nei pack.
- Abbonamento venduto solo dal sito con Stripe (le commissioni degli store su 2,99 € sono troppo alte).
- Al lancio della Fase 1 tutto è Free; il Pro si attiva alla fine della Fase 2.
- Con Stripe (1,5% + 0,25 € per carta europea standard) e IVA al 22% se dovuta, restano circa 2,16 € al mese o 19,86 € all'anno per abbonato.

## Accesso e wallet

- **Accesso:** email con codice monouso a 6 cifre, oppure Google. Nessuna password.
- **Collegamento di un wallet**, dopo l'accesso:
  1. **Verificato:** l'utente firma un messaggio con Phantom, MetaMask o un altro wallet; il backend controlla la firma (Solana o Ethereum).
  2. **Sola lettura:** l'utente incolla l'indirizzo.
- Polygon e Base usano indirizzi Ethereum: una firma Ethereum copre Courtyard e Beezie su Base.
- **Wallet integrati:** chi usa Courtyard con l'email ha un wallet gestito da Privy che in genere non firma su altri siti: si aggiunge in sola lettura. La Guida spiega dove trovare l'indirizzo. Mai chiedere la chiave privata.
- **Anteprima senza accesso:** un indirizzo incollato mostra il riepilogo senza salvarlo.
- **Avvisi:** email dell'account o notifica push (app e browser), a scelta dell'utente.
- **App mobile:** si parte con sito e PWA; l'app nativa arriva dopo. Per iOS va verificato se serve anche Sign in with Apple.

## Landing page

Struttura (stile Registro chiaro, tema chiaro e scuro):

1. Apertura: "Tutti i tuoi pack digitali, in un solo posto", con "Accedi con email o Google" e "Prova senza accesso".
2. Cosa puoi fare: le funzionalità F1, F5, F2, F6, F7, F8 in sei card (F8 con etichetta Pro).
3. Come funziona: accedi, collega i wallet, leggi i numeri.
4. Sicurezza: si firma solo un messaggio o si incolla l'indirizzo; nessuna transazione, nessun accesso ai fondi.
5. Prezzi: Free e Pro, annuale in evidenza.
6. Domande frequenti, compresa "Uso Courtyard con l'email: come collego il mio wallet?".
7. Piè di pagina: privacy, termini, indipendenza dalle piattaforme. Il Telefono Verde Nazionale dell'ISS resta nella Guida (domande frequenti) e in fondo alle email di avviso.

Vincoli: nomi delle piattaforme solo come testo, senza loghi; nessuna immagine di pack o di carte estratte; nessun link per acquistare. Pagine pre-generate per i motori di ricerca, nello stesso progetto Vue. Riferimento visivo: [tela della landing](https://claude.ai/artifact/BBSveBRMaVjncxHYF9TpPj).

## Sezione Guida

Raggiungibile da ogni pagina. Contiene: panoramica, primi passi (accesso, collegamento di un wallet), una sezione per funzionalità (comprese carte seguite, differenze di prezzo con i limiti dei dati, pack seguiti, confronto del ritiro e carte salvate), dove trovare l'indirizzo del wallet su ciascuna piattaforma, domande frequenti, contatti.
