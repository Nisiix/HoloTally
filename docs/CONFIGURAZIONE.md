# Configurazione

Le variabili stanno in `.env` (mai nel repository); i nomi sono in `.env.example`. Come ottenere ogni valore: [SERVIZI-ESTERNI.md](SERVIZI-ESTERNI.md).

Le variabili che iniziano con `VITE_` finiscono nel codice del browser: solo valori pubblici. Tutte le altre restano sul server (Edge Functions, indicizzatore).

| Variabile | Dove serve | Significato |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | App | URL del progetto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | App | Chiave pubblica di Supabase; i dati sono protetti dalla sicurezza a livello di riga |
| `SUPABASE_SERVICE_ROLE_KEY` | Indicizzatore, Edge Functions | Chiave con accesso completo al database. Solo lato server |
| `SOLANA_RPC_URL` | Indicizzatore | Endpoint RPC di Solana con la chiave del provider |
| `POLYGON_RPC_URL` | Indicizzatore | Endpoint RPC di Polygon |
| `BASE_RPC_URL` | Indicizzatore | Endpoint RPC di Base |
| `DUNE_API_KEY` | Indicizzatore (facoltativa) | Recupero dello storico con query Dune scritte da noi |
| `PSA_API_TOKEN` | Edge Functions | Dettagli dei certificati PSA (piano gratuito, 100 chiamate al giorno) |
| `STRIPE_SECRET_KEY` | Edge Functions | Creazione del checkout e gestione degli abbonamenti |
| `STRIPE_WEBHOOK_SECRET` | Edge Functions | Verifica della firma dei webhook Stripe |
| `VITE_STRIPE_PUBLISHABLE_KEY` | App | Chiave pubblica di Stripe |
| `VAPID_PUBLIC_KEY` | App, Edge Functions | Chiave pubblica delle notifiche push web |
| `VAPID_PRIVATE_KEY` | Edge Functions | Chiave privata delle notifiche push web |
| `EMAIL_PROVIDER_API_KEY` | Edge Functions | Invio delle email di avviso; nome definitivo quando si sceglie il provider |

## Configurazione non in variabili

- **Registro degli indirizzi delle piattaforme:** tabella `indirizzi_piattaforma`, caricata da una migrazione a partire da `DATI-ONCHAIN.md`.
- **Prezzi dei piani:** prodotti e prezzi creati in Stripe; l'app legge gli identificativi dei prezzi dalla configurazione del progetto.
- **Testi dell'interfaccia:** file di traduzione italiano e inglese.
