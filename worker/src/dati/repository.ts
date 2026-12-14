/**
 * Repository su D1 per i gestori delle API (oggi in supabase/functions/<nome>/gestore.ts).
 * Stessi nomi e stesse interfacce di supabase/functions/_shared/repository.ts, con D1 al posto
 * del client Supabase: i gestori si potranno riusare senza modifiche. Accesso da server, senza utente
 * implicito: i gestori passano l'id dell'utente autenticato dove serve.
 */
import type { Chain, IndirizzoPiattaforma, Lingua, Movimento, TabellaCambi } from '@holotally/core';
import type { Abbonamento, RepoAbbonamenti } from '../../../supabase/functions/_shared/abbonamenti.ts';
import type { IscrizionePush } from '../../../supabase/functions/_shared/push.ts';
import type { RepoNonce } from '../../../supabase/functions/wallet-nonce/gestore.ts';
import type { RepoVerifica, WalletSalvato } from '../../../supabase/functions/wallet-verifica/gestore.ts';
import type { CachePsa, CartaCertificato, Certificato } from '../../../supabase/functions/certificato/gestore.ts';
import type { RepoWebhook } from '../../../supabase/functions/stripe-webhook/gestore.ts';
import type { LimiteAttivo, Preferenze, RepoAvvisi } from '../../../supabase/functions/avvisi/gestore.ts';
import type { RepoPushProva } from '../../../supabase/functions/push-prova/gestore.ts';
import { elencoJson, istante, istanteOpzionale } from './comune.ts';
import { eliminaAccount } from './account.ts';
import { indirizzoCanonico, erroreWallet } from './wallet.ts';

// ───────────── Wallet ─────────────

export function repoNonce(db: D1Database): RepoNonce {
  return {
    async creaNonce(n) {
      const id = await db
        .prepare('insert into nonce_firma (utente, famiglia, indirizzo, messaggio, scade) values (?1, ?2, ?3, ?4, ?5) returning id')
        .bind(n.utente, n.famiglia, indirizzoCanonico(n.famiglia, n.indirizzo), n.messaggio, istante(n.scade))
        .first<string>('id');
      if (id === null) throw new Error('Inserimento del nonce senza id');
      return id;
    },
  };
}

const COLONNE_WALLET = 'id, famiglia, indirizzo, etichetta, stato';

export function repoVerifica(db: D1Database): RepoVerifica {
  return {
    async leggiNonce(id) {
      const r = await db
        .prepare('select id, utente, famiglia, indirizzo, messaggio, scade, usato_il from nonce_firma where id = ?1')
        .bind(id)
        .first<Record<string, string | null>>();
      if (!r) return null;
      return {
        id: r.id!,
        utente: r.utente!,
        famiglia: r.famiglia as 'solana' | 'evm',
        indirizzo: r.indirizzo!,
        messaggio: r.messaggio!,
        scade: r.scade!,
        usatoIl: r.usato_il ?? null,
      };
    },
    async segnaUsato(id, ora) {
      const r = await db.prepare('update nonce_firma set usato_il = ?2 where id = ?1 and usato_il is null').bind(id, istante(ora)).run();
      return r.meta.changes === 1;
    },
    async salvaVerificato(w) {
      const indirizzo = indirizzoCanonico(w.famiglia, w.indirizzo);
      try {
        // Promuove il wallet già presente in sola lettura; altrimenti lo inserisce (trigger del limite).
        const promosso = await db
          .prepare(
            `update wallet_utente set stato = 'verificato', etichetta = coalesce(?4, etichetta)
             where utente = ?1 and famiglia = ?2 and indirizzo = ?3
             returning ${COLONNE_WALLET}`,
          )
          .bind(w.utente, w.famiglia, indirizzo, w.etichetta)
          .first<WalletSalvato>();
        if (promosso) return promosso;
        const nuovo = await db
          .prepare(
            `insert into wallet_utente (utente, famiglia, indirizzo, etichetta, stato) values (?1, ?2, ?3, ?4, 'verificato')
             returning ${COLONNE_WALLET}`,
          )
          .bind(w.utente, w.famiglia, indirizzo, w.etichetta)
          .first<WalletSalvato>();
        if (!nuovo) throw new Error('Inserimento del wallet senza riga restituita');
        return nuovo;
      } catch (e) {
        throw await erroreWallet(db, w.utente, e);
      }
    },
  };
}

// ───────────── Dati pubblici ─────────────

export function leggiRegistro(db: D1Database): () => Promise<IndirizzoPiattaforma[]> {
  return async () => {
    const { results } = await db
      .prepare('select piattaforma, chain, indirizzo, ruolo, valido_da, valido_a, fonte from indirizzi_piattaforma order by id')
      .all<Record<string, string | null>>();
    return results.map((r) => ({
      piattaforma: r.piattaforma as IndirizzoPiattaforma['piattaforma'],
      chain: r.chain as Chain,
      indirizzo: r.indirizzo!,
      ruolo: r.ruolo as IndirizzoPiattaforma['ruolo'],
      validoDa: r.valido_da ?? null,
      validoA: r.valido_a ?? null,
      fonte: r.fonte!,
    }));
  };
}

export function carteDaCertificato(db: D1Database): (grader: 'PSA', numero: string) => Promise<CartaCertificato[]> {
  return async (grader, numero) => {
    const { results } = await db
      .prepare('select id, piattaforma, nome, voto from carte where grader = ?1 and certificato = ?2 order by id limit 50')
      .bind(grader, numero)
      .all<CartaCertificato>();
    return results;
  };
}

export function cachePsa(db: D1Database): CachePsa {
  return {
    async leggi(numero) {
      const r = await db.prepare('select certificato, letto_il from cache_psa where numero = ?1').bind(numero).first<{
        certificato: string | null;
        letto_il: string;
      }>();
      if (!r) return null;
      return { certificato: r.certificato === null ? null : (JSON.parse(r.certificato) as Certificato), lettoIl: r.letto_il };
    },
    async salva(numero, certificato, lettoIl) {
      await db
        .prepare(
          `insert into cache_psa (numero, certificato, letto_il) values (?1, ?2, ?3)
           on conflict (numero) do update set certificato = excluded.certificato, letto_il = excluded.letto_il`,
        )
        .bind(numero, certificato === null ? null : JSON.stringify(certificato), istante(lettoIl))
        .run();
    },
  };
}

// ───────────── Abbonamenti ─────────────

export function repoAbbonamenti(db: D1Database): RepoAbbonamenti {
  return {
    async leggi(utente) {
      const r = await db
        .prepare(
          `select stato, intervallo, scadenza, prova_fino, prova_usata, stripe_customer, stripe_subscription
           from abbonamenti where utente = ?1`,
        )
        .bind(utente)
        .first<Record<string, unknown>>();
      if (!r) return null;
      return {
        stato: (r.stato as string | null) ?? null,
        intervallo: (r.intervallo as Abbonamento['intervallo']) ?? null,
        scadenza: (r.scadenza as string | null) ?? null,
        provaFino: (r.prova_fino as string | null) ?? null,
        provaUsata: r.prova_usata === 1,
        stripeCustomer: (r.stripe_customer as string | null) ?? null,
        stripeSubscription: (r.stripe_subscription as string | null) ?? null,
      };
    },
    async salvaCliente(utente, cliente) {
      await db
        .prepare(
          `insert into abbonamenti (utente, stripe_customer, aggiornato) values (?1, ?2, ?3)
           on conflict (utente) do update set stripe_customer = excluded.stripe_customer, aggiornato = excluded.aggiornato`,
        )
        .bind(utente, cliente, new Date().toISOString())
        .run();
    },
  };
}

export function repoWebhook(db: D1Database): RepoWebhook {
  const abbonamenti = repoAbbonamenti(db);
  return {
    async utenteDaCliente(cliente) {
      return db.prepare('select utente from abbonamenti where stripe_customer = ?1').bind(cliente).first<string>('utente');
    },
    async aggiornaAbbonamento(utente, d) {
      // La prova usata non torna mai indietro: si scrive solo quando è vera.
      await db
        .prepare(
          `insert into abbonamenti (utente, stato, intervallo, scadenza, stripe_customer, stripe_subscription, prova_usata, aggiornato)
           values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
           on conflict (utente) do update set stato = excluded.stato, intervallo = excluded.intervallo,
             scadenza = excluded.scadenza, stripe_customer = excluded.stripe_customer,
             stripe_subscription = excluded.stripe_subscription, aggiornato = excluded.aggiornato,
             prova_usata = max(abbonamenti.prova_usata, excluded.prova_usata)`,
        )
        .bind(utente, d.stato, d.intervallo, istanteOpzionale(d.scadenza), d.stripeCustomer, d.stripeSubscription, d.provaUsata ? 1 : 0,
          new Date().toISOString())
        .run();
    },
    salvaCliente: abbonamenti.salvaCliente,
  };
}

/** Elimina l'utente di Better Auth e, a cascata, tutti i suoi dati. */
export function eliminaUtente(db: D1Database): (id: string) => Promise<void> {
  return async (id) => {
    await eliminaAccount(db, id);
  };
}

// ───────────── Avvisi e push ─────────────

async function iscrizioniPush(db: D1Database, utente: string): Promise<IscrizionePush[]> {
  const { results } = await db
    .prepare('select id, endpoint, p256dh, auth from iscrizioni_push where utente = ?1 order by creato, rowid')
    .bind(utente)
    .all<IscrizionePush>();
  return results;
}

async function eliminaIscrizione(db: D1Database, id: string): Promise<void> {
  await db.prepare('delete from iscrizioni_push where id = ?1').bind(id).run();
}

export function repoAvvisi(db: D1Database): RepoAvvisi {
  return {
    async limitiAttivi() {
      const { results } = await db
        .prepare('select id, utente, periodo, piattaforma, importo_eur, canale, attivo, ultimo_avviso from limiti where attivo = 1 order by id')
        .all<Record<string, unknown>>();
      return results.map((r): LimiteAttivo => ({
        id: r.id as string,
        utente: r.utente as string,
        periodo: r.periodo as LimiteAttivo['periodo'],
        piattaforma: (r.piattaforma as LimiteAttivo['piattaforma']) ?? null,
        importoEur: Number(r.importo_eur),
        canale: r.canale as LimiteAttivo['canale'],
        attivo: r.attivo === 1,
        ultimoAvviso: (r.ultimo_avviso as string | null) ?? null,
      }));
    },
    async walletDegliUtenti(utenti) {
      if (utenti.length === 0) return [];
      const { results } = await db
        .prepare('select utente, indirizzo from wallet_utente where utente in (select value from json_each(?1)) order by utente, creato, rowid')
        .bind(elencoJson(utenti))
        .all<{ utente: string; indirizzo: string }>();
      return results;
    },
    async acquistiDal(indirizzi, dal) {
      if (indirizzi.length === 0) return [];
      const { results } = await db
        .prepare(
          `select chain, tx, indice_evento, data, wallet, piattaforma, tipo, importo_micro, token, stimato
           from movimenti
           where wallet in (select value from json_each(?1)) and tipo = 'acquisto_pack' and data >= ?2
           order by id`,
        )
        .bind(elencoJson(indirizzi), istante(dal))
        .all<Record<string, unknown>>();
      return results.map((r): Movimento => ({
        chain: r.chain as Movimento['chain'],
        tx: r.tx as string,
        indiceEvento: Number(r.indice_evento),
        data: r.data as string,
        wallet: r.wallet as string,
        piattaforma: r.piattaforma as Movimento['piattaforma'],
        tipo: r.tipo as Movimento['tipo'],
        importoMicro: Number(r.importo_micro),
        token: r.token as string,
        stimato: r.stimato === 1,
      }));
    },
    async cambiDal(dal) {
      const giorno = dal.toISOString().slice(0, 10);
      let { results } = await db
        .prepare('select giorno, eur_per_usd from cambi_eur where giorno >= ?1 order by giorno')
        .bind(giorno)
        .all<{ giorno: string; eur_per_usd: number }>();
      if (results.length === 0) {
        // Nessun cambio recente: si usa l'ultimo disponibile.
        ({ results } = await db
          .prepare('select giorno, eur_per_usd from cambi_eur order by giorno desc limit 1')
          .all<{ giorno: string; eur_per_usd: number }>());
      }
      return new Map(results.map((r) => [r.giorno, Number(r.eur_per_usd)])) as TabellaCambi;
    },
    async preferenze(utenti) {
      if (utenti.length === 0) return new Map();
      const { results } = await db
        .prepare('select utente, lingua, consenso_email, consenso_push from preferenze where utente in (select value from json_each(?1))')
        .bind(elencoJson(utenti))
        .all<{ utente: string; lingua: Lingua; consenso_email: number; consenso_push: number }>();
      return new Map(
        results.map((p): [string, Preferenze] => [p.utente, { lingua: p.lingua, consensoEmail: p.consenso_email === 1, consensoPush: p.consenso_push === 1 }]),
      );
    },
    async emailUtente(utente) {
      return db.prepare('select email from "user" where id = ?1').bind(utente).first<string>('email');
    },
    iscrizioniPush: (utente) => iscrizioniPush(db, utente),
    eliminaIscrizione: (id) => eliminaIscrizione(db, id),
    async segnaAvvisato(limite, quando) {
      await db.prepare('update limiti set ultimo_avviso = ?2 where id = ?1').bind(limite, istante(quando)).run();
    },
  };
}

export function repoPushProva(db: D1Database): RepoPushProva {
  return {
    iscrizioniPush: (utente) => iscrizioniPush(db, utente),
    eliminaIscrizione: (id) => eliminaIscrizione(db, id),
    async lingua(utente) {
      const lingua = await db.prepare('select lingua from preferenze where utente = ?1').bind(utente).first<Lingua>('lingua');
      return lingua ?? 'it';
    },
  };
}
