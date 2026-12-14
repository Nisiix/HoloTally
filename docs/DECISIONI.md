# Decisioni

Registro delle scelte importanti. Formato: data, decisione, alternative scartate, motivo.

## Prese

| Data | Decisione | Alternative scartate | Motivo |
| --- | --- | --- | --- |
| 2026-12-14 | Piattaforma di sola lettura, senza servizio di opening | Offrire aperture di pack | Niente magazzino, niente gioco, niente fondi da custodire |
| 2026-12-14 | Solo dati on-chain e API pubbliche o self-service | Cardmarket, eBay Marketplace Insights | Cardmarket chiusa a nuove richieste; eBay concede l'API solo su approvazione |
| 2026-12-14 | Costo atteso di una carta incluso, in forma neutra e accanto al prezzo per comprarla | Escluderlo come rischio di pubblicità del gioco | È un'informazione utile se non diventa un invito ad aprire |
| 2026-12-14 | Esclusi verifica della casualità, classifiche dei pack, link affiliati | Includerli | Rischio di pubblicità indiretta del gioco (art. 9 Decreto Dignità) |
| 2026-12-14 | Funzionalità F1–F8, compresi portfolio multi-chain e prezzi tra piattaforme | Escludere ciò che SlabClaw già offre | Servono all'utente in un unico posto; SlabClaw copre solo Pokémon vintage |
| 2026-12-14 | Accesso con email (codice monouso) o Google; wallet collegati dopo l'accesso, con firma o in sola lettura | Accesso solo con wallet | Chi usa Courtyard con l'email ha un wallet integrato che non firma su altri siti |
| 2026-12-14 | Free con 2 wallet; Pro a 2,99 € al mese o 24,99 € all'anno, prova di 14 giorni | Free con 1 wallet; prezzo legato alla spesa | Tutela gratuita; il prezzo non deve dipendere da quanto si spende nei pack |
| 2026-12-14 | Pagamenti con Stripe solo dal sito | Acquisti in-app dagli store | Le commissioni degli store pesano troppo su 2,99 € |
| 2026-12-14 | Prima sito e PWA, poi app nativa | App nativa da subito | Meno lavoro iniziale, stesso codice con Capacitor |
| 2026-12-14 | Stack Vue 3 + Ionic + Capacitor + TypeScript, Supabase, indicizzatore TypeScript schedulato | Backend dedicato | Stack già conosciuto; l'indicizzatore resta separato per i limiti di durata delle Edge Functions |
| 2026-12-14 | Stile "Registro chiaro" con tema scuro da pulsante, trasformato in design system | Notte, Collezionista, Espressivo (quest'ultimo tenuto come confronto) | Aspetto da finanza personale, non da sito di gioco |
| 2026-12-14 | Nome: HoloTally | SlabLedger (già usato da due app di carte collezionabili), CrossPull, PackChain, RipReceipt, PullRegistry, HoloReceipt, PullJournal | Richiama le carte olografiche e il conteggio; .com e .app liberi al 14/12/2026; nessun prodotto o marchio USA omonimo trovato |
| 2026-12-14 | Colore d'accento Ardesia (#3E5A78 chiaro, #A9C1DC scuro) | Petrolio, Blu inchiostro, Blu oceano, Ametista | Sobrio e lontano dal verde del risultato positivo; tutti i testi oltre 4,5:1 nei due temi |
| 2026-12-14 | Da DefiLlama e Varible si prendono solo indirizzi ed eventi; decodificatori scritti da zero | Riusare il loro codice | Regola del progetto: il codice altrui non si copia |

## Aperte

| Tema | Opzioni | Proposta |
| --- | --- | --- |
| Provider RPC | Helius o QuickNode per Solana; Alchemy o QuickNode per Polygon e Base | Decidere in Fase 0 confrontando piani gratuiti e limiti |
| Provider email per gli avvisi | Resend, Brevo, Postmark | Scegliere in Fase 1; Supabase Auth invia i codici con il proprio SMTP configurabile |
| Notifiche push nell'app nativa | Firebase Cloud Messaging, OneSignal | Decidere quando si avvia l'app nativa |
| Hosting dell'app e dell'indicizzatore | Netlify, Vercel, Cloudflare Pages per l'app; GitHub Actions o un piccolo server per l'indicizzatore | Decidere in Fase 1 |
| Marchio e domini di HoloTally | Registrare holotally.com e .app; marchio UE (EUIPO) o italiano (UIBM) | Registrare i domini subito; verificare TMview e UIBM prima del deposito |
| Framework di test | Vitest + Playwright | Confermare all'inizializzazione |
| Sign in with Apple | Necessario o no per l'app iOS | Verificare le regole Apple prima dell'app nativa |
