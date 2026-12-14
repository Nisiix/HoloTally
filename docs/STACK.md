# Stack

Versioni installate all'inizializzazione (14/12/2026): Node.js 22.18+, TypeScript 5.9.3, Vue 3.5.47, Ionic 9.1.0, Capacitor 9.2.0, vue-i18n 11.5.0, Vite 8.4.3, vite-plugin-pwa 2.0.0, Vitest 5.1.2, Playwright 1.66.0, @supabase/supabase-js 2.120.0, PGlite 0.6.3, @noble/curves e @noble/hashes 2.5.0, @scure/base 2.5.1. Edge Functions su Deno 2 con le stesse librerie tramite `npm:` e `jsr:@negrel/webpush` per le notifiche.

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
| Firme dei wallet | @noble/curves (ed25519, secp256k1), @noble/hashes (keccak), @scure/base (base58) | Librerie piccole, verificate e senza dipendenze; funzionano in browser, Node e Deno |
| Cambi | Frankfurter (dati BCE) | API pubblica senza chiave |
| Email | Resend | Avvisi e SMTP dei codici di accesso |
| Hosting | GitHub Pages per l'app (Cloudflare Pages come alternativa con dominio proprio), GitHub Actions per l'indicizzatore | Gratuiti, nessun account in più |
| Test | Vitest (logica, componenti, Edge Functions), PGlite (migrazioni e RLS), Playwright (flussi) | Test prima del codice, intera suite a ogni modifica |

## Escluse

- Cardmarket API: chiusa a nuove richieste.
- eBay Marketplace Insights: rilascio limitato su approvazione.
- Accesso solo con wallet: escludeva chi usa i wallet integrati delle piattaforme.
