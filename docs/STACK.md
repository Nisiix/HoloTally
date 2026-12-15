# Stack

Versioni installate (14/12/2026): Node.js 22.18+, TypeScript 5.9.3, Vue 3.5.47, Ionic 9.1.0, Capacitor 9.2.0, vue-i18n 11.5.0, Vite 8.4.3, vite-plugin-pwa 2.0.0, Vitest 5.1.2, Playwright 1.66.0, Wrangler 4.173.1, @cloudflare/workers-types 5.20261211, Better Auth 1.7.30, @noble/curves e @noble/hashes 2.5.0, @scure/base 2.5.1.

| Area | Tecnologia | Perché |
| --- | --- | --- |
| App | Vue 3 + TypeScript | Stack già usato in altri progetti; componenti leggeri |
| UI mobile e web | Ionic + Capacitor | Web, PWA e app native dallo stesso codice |
| Stile | Design system Registro chiaro (`design/`) sopra Material Design 3 | Scelto il 14 dicembre 2026; tema chiaro e scuro |
| Landing | Pagine pre-generate nello stesso progetto Vue | Indicizzazione nei motori di ricerca senza un secondo progetto |
| Hosting e API | Un Worker Cloudflare (piano gratuito): file statici di `app/dist` e API `/api` sullo stesso dominio | Un solo fornitore, niente CORS né token nel browser, nessuna pausa per inattività |
| Database | Cloudflare D1 (SQLite) | Incluso nel piano gratuito; l'isolamento tra utenti è nel codice di `worker/src/dati` (D1 non ha RLS) |
| Accesso | Better Auth su D1: codice via email e Google, cookie httpOnly | Libreria che gira nel Worker; niente password, che costerebbero troppa CPU nel piano gratuito |
| Avvisi | Cron Trigger del Worker ogni 15 minuti, a lotti (limiti; carte e pack seguiti in un trigger sfasato) | Nessun servizio in più |
| Indicizzatore | Lavori TypeScript su GitHub Actions che scrivono attraverso l'API interna del Worker | Il piano gratuito dei Worker concede 10 ms di CPU per richiesta; Actions è gratuito per i repository pubblici |
| Letture on-chain | Provider RPC con chiave self-service per Solana e Polygon/Base | Nessuna approvazione richiesta; limiti più larghi dei nodi pubblici |
| Storico e controlli | Dune (facoltativo), DefiLlama (API pubblica) | Recupero dello storico e confronto dei totali |
| Dati carte | PSA Public API (piano gratuito, 100 chiamate al giorno, con cache) | Dettagli dei certificati |
| Pagamenti | Stripe via REST (solo dal sito) | Abbonamento Pro in euro, senza SDK |
| Notifiche | Web Push (VAPID) scritto con Web Crypto per browser e PWA; servizio push nativo per l'app | Avvisi sui limiti, una dipendenza in meno nel Worker |
| Firme dei wallet | @noble/curves (ed25519, secp256k1), @noble/hashes (keccak), @scure/base (base58) | Librerie piccole, verificate e senza dipendenze; funzionano in browser, Node e Worker |
| Cambi | Frankfurter (dati BCE) | API pubblica senza chiave |
| Email | Resend (API HTTP) | Codici di accesso e avvisi |
| Automazioni | GitHub Actions: CI, pubblicazione su Cloudflare, indicizzatore | Gratuite con repository pubblico |
| Test | Vitest (logica, componenti, gestori, Worker con D1 su `node:sqlite`), Playwright (flussi) | Test prima del codice, intera suite a ogni modifica |

## Escluse

- Cardmarket API: chiusa a nuove richieste.
- eBay Marketplace Insights: rilascio limitato su approvazione.
- Accesso solo con wallet: escludeva chi usa i wallet integrati delle piattaforme.
- Supabase e GitHub Pages: usati fino al 14/12/2026, sostituiti da Cloudflare (vedi [DECISIONI.md](DECISIONI.md)).
