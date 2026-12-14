# Servizi esterni (bozza)

Guida alla configurazione dei servizi che il progetto userà. È una bozza: i passaggi nelle interfacce dei servizi vanno ricontrollati quando li si configura davvero, perché cambiano spesso. I servizi con provider ancora da scegliere sono indicati. Valori reali mai in questo file.

## Supabase

1. **A cosa serve:** database, accesso con email e Google, sicurezza a livello di riga, Edge Functions per API e avvisi. Senza, l'app non funziona.
2. **Account e piano:** supabase.com. Il piano gratuito basta per sviluppo e beta; i progetti gratuiti si sospendono dopo un periodo di inattività. In produzione valutare il piano a pagamento.
3. **Passaggi:**
   1. Crea un progetto, regione in Europa (dati degli utenti europei).
   2. Authentication → Providers: attiva Email con codice monouso (OTP) e disattiva la password.
   3. Authentication → Providers → Google: inserisci Client ID e Client Secret di Google (sezione sotto).
   4. Authentication → URL Configuration: imposta il dominio dell'app e gli URL di ritorno consentiti (sviluppo e produzione).
   5. Authentication → SMTP: collega il provider email scelto, così i codici non partono dal servizio di prova di Supabase.
4. **Chiavi:** URL del progetto, chiave pubblicabile, chiave service role (solo server).
5. **Dove inserirle:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; per le Edge Functions come secret del progetto.
6. **Verifica:** accesso con un'email di prova: arriva un codice a 6 cifre e l'accesso riesce.
7. **Problemi comuni:** codice che non arriva (SMTP non configurato o finito in spam); errore di redirect (URL di ritorno non consentito).
8. **Ambienti:** un progetto per sviluppo e uno per produzione.

## Google (accesso con Google)

1. **A cosa serve:** pulsante "Accedi con Google". Senza, resta solo l'accesso con email.
2. **Account:** Google Cloud Console, gratuito.
3. **Passaggi:**
   1. Crea un progetto, poi configura la schermata di consenso OAuth (tipo esterno, solo email e profilo base).
   2. Credenziali → Crea ID client OAuth → Applicazione web.
   3. Origini JavaScript autorizzate: il dominio dell'app. URI di reindirizzamento: l'URL di callback indicato da Supabase nella pagina del provider Google.
4. **Chiavi:** Client ID e Client Secret.
5. **Dove inserirle:** nel provider Google di Supabase (non nel repository).
6. **Verifica:** accesso con un account Google di prova.
7. **Problemi comuni:** `redirect_uri_mismatch` (URI di callback diverso da quello di Supabase).
8. **Ambienti:** aggiungere sia l'URL di sviluppo sia quello di produzione.

## Provider RPC (da scegliere)

1. **A cosa serve:** l'indicizzatore legge transazioni ed eventi su Solana, Polygon e Base. I nodi pubblici gratuiti hanno limiti troppo bassi.
2. **Account e piano:** provider con registrazione self-service e piano gratuito (ad esempio Helius o QuickNode per Solana, Alchemy o QuickNode per Polygon e Base). Confrontare i limiti in Fase 0.
3. **Passaggi:** crea un'app o endpoint per ciascuna rete (Solana mainnet, Polygon mainnet, Base mainnet).
4. **Chiavi:** URL dell'endpoint con la chiave inclusa.
5. **Dove inserirle:** `SOLANA_RPC_URL`, `POLYGON_RPC_URL`, `BASE_RPC_URL`.
6. **Verifica:** una richiesta del numero dell'ultimo blocco o slot risponde senza errori.
7. **Problemi comuni:** errori 429 (limite superato): letture più lente, cache, recupero dello storico distribuito nel tempo.

## PSA Public API

1. **A cosa serve:** dettagli del certificato (carta, voto) per la storia dello slab e la ricerca per certificato. Senza, la ricerca per certificato non funziona.
2. **Account e piano:** account gratuito sul sito PSA, poi pagina dell'API pubblica. Piano gratuito: 100 chiamate al giorno.
3. **Passaggi:** accedi, genera il token dalla pagina dell'API.
4. **Chiavi:** token di accesso.
5. **Dove inserirla:** `PSA_API_TOKEN` (solo server).
6. **Verifica:** richiesta di un certificato noto restituisce nome e voto.
7. **Problemi comuni:** limite giornaliero: salvare ogni risposta in `carte` e non richiederla di nuovo. Verificare i termini d'uso per un prodotto commerciale.

## Stripe

1. **A cosa serve:** abbonamento Pro. Senza, esiste solo il piano Free.
2. **Account:** stripe.com, conto italiano. Commissione indicativa 1,5% + 0,25 € per carte europee standard.
3. **Passaggi:**
   1. Crea il prodotto "Pro" con due prezzi ricorrenti: 2,99 € al mese e 24,99 € all'anno, con prova di 14 giorni.
   2. Attiva il portale clienti (disdetta e cambio piano).
   3. Developers → Webhooks: aggiungi l'endpoint della Edge Function con gli eventi di checkout e di abbonamento.
   4. Imposta le tasse in base al regime fiscale di chi vende.
4. **Chiavi:** chiave segreta, chiave pubblicabile, segreto del webhook.
5. **Dove inserirle:** `STRIPE_SECRET_KEY`, `VITE_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`.
6. **Verifica:** in modalità test, un pagamento con una carta di prova di Stripe attiva il Pro nell'app.
7. **Problemi comuni:** webhook rifiutato (segreto sbagliato o dell'ambiente sbagliato).
8. **Ambienti:** chiavi di test in sviluppo, chiavi live solo in produzione.

## Notifiche push web

1. **A cosa serve:** avvisi sui limiti nel browser e nella PWA.
2. **Account:** nessuno; si generano due chiavi VAPID con la libreria web-push.
3. **Dove inserirle:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`.
4. **Verifica:** iscrizione dalla pagina impostazioni e notifica di prova ricevuta.
5. **Problemi comuni:** su iOS le notifiche web arrivano solo se la PWA è aggiunta alla schermata Home.

## Provider email per gli avvisi (da scegliere)

Resend, Brevo o Postmark. Servono: dominio verificato (record SPF, DKIM e DMARC), una chiave API (`EMAIL_PROVIDER_API_KEY`) e lo stesso provider configurato come SMTP in Supabase. Verifica: email di prova consegnata senza finire nello spam.

## Dune (facoltativo)

Recupero dello storico tramite query scritte da noi. Account su dune.com, chiave API dalle impostazioni (`DUNE_API_KEY`). Verificare i limiti del piano gratuito.

## DefiLlama

API pubblica senza chiave, usata solo dal controllo giornaliero dei totali. Nessuna configurazione.
