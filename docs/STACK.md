# Stack

Versioni: le stabili correnti al momento dell'inizializzazione, da annotare qui.

| Area | Tecnologia | Perché |
| --- | --- | --- |
| App | Vue 3 + TypeScript | Stack già usato in altri progetti; componenti leggeri |
| UI mobile e web | Ionic + Capacitor | Web, PWA e app native dallo stesso codice |
| Stile | Design system Registro chiaro (`design/`) sopra Material Design 3 | Scelto il 14 dicembre 2026; tema chiaro e scuro |
| Landing | Pagine pre-generate nello stesso progetto Vue | Indicizzazione nei motori di ricerca senza un secondo progetto |
| Database e autenticazione | Supabase (Postgres, Auth con codice email e Google, RLS) | Accesso pronto, sicurezza a livello di riga |
| API e avvisi | Supabase Edge Functions | Vicino al database; verifica delle firme, webhook, invio avvisi |
| Indicizzatore | Worker TypeScript schedulato (GitHub Actions o piccolo server) | Le Edge Functions hanno limiti di durata; l'indicizzazione può durare a lungo |
| Letture on-chain | Provider RPC con chiave self-service per Solana e Polygon/Base | Nessuna approvazione richiesta; limiti più larghi dei nodi pubblici |
| Storico e controlli | Dune (facoltativo), DefiLlama (API pubblica) | Recupero dello storico e confronto dei totali |
| Dati carte | PSA Public API (piano gratuito, 100 chiamate al giorno, con cache) | Dettagli dei certificati |
| Pagamenti | Stripe (solo dal sito) | Abbonamento Pro in euro |
| Notifiche | Web Push (VAPID) per browser e PWA; servizio push nativo per l'app | Avvisi sui limiti |
| Test | Da scegliere all'inizializzazione (proposta: Vitest per la logica, Playwright per i flussi) | Test prima del codice, intera suite a ogni modifica |

## Escluse

- Cardmarket API: chiusa a nuove richieste.
- eBay Marketplace Insights: rilascio limitato su approvazione.
- Accesso solo con wallet: escludeva chi usa i wallet integrati delle piattaforme.
