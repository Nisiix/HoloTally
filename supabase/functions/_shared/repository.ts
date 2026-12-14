/**
 * Repository sul database Supabase (chiave service role) per i gestori.
 * Unico punto in cui le Edge Functions conoscono tabelle e colonne; i gestori vedono solo le interfacce.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Chain, IndirizzoPiattaforma, Lingua, Movimento, TabellaCambi } from '@holotally/core';
import type { Abbonamento, RepoAbbonamenti } from './abbonamenti.ts';
import { erroreDaDb, type ErrorePostgrest } from './errori-db.ts';
import type { IscrizionePush } from './push.ts';
import type { RepoNonce } from '../wallet-nonce/gestore.ts';
import type { RepoVerifica, WalletSalvato } from '../wallet-verifica/gestore.ts';
import type { CachePsa, CartaCertificato, Certificato } from '../certificato/gestore.ts';
import type { RepoWebhook } from '../stripe-webhook/gestore.ts';
import type { LimiteAttivo, Preferenze, RepoAvvisi } from '../avvisi/gestore.ts';
import type { RepoPushProva } from '../push-prova/gestore.ts';

type Risultato<T> = { data: T | null; error: ErrorePostgrest | null };

const PAGINA = 1000;
/** Valori per filtro `in`: blocchi piccoli per non superare la lunghezza massima dell'URL. */
const BLOCCO_IN = 100;

function dati<T>(r: Risultato<T>): T {
  if (r.error) throw erroreDaDb(r.error);
  return r.data as T;
}

async function tutteLePagine<T>(pagina: (da: number, a: number) => PromiseLike<Risultato<T[]>>): Promise<T[]> {
  const righe: T[] = [];
  for (let da = 0; ; da += PAGINA) {
    const parte = dati(await pagina(da, da + PAGINA - 1)) ?? [];
    righe.push(...parte);
    if (parte.length < PAGINA) return righe;
  }
}

function aBlocchi<T>(valori: readonly T[], dimensione = BLOCCO_IN): T[][] {
  const blocchi: T[][] = [];
  for (let i = 0; i < valori.length; i += dimensione) blocchi.push(valori.slice(i, i + dimensione));
  return blocchi;
}

// ───────────── Wallet ─────────────

export function repoNonce(c: SupabaseClient): RepoNonce {
  return {
    async creaNonce(n) {
      const r = await c.from('nonce_firma').insert(n).select('id').single();
      return dati<{ id: string }>(r).id;
    },
  };
}

const COLONNE_WALLET = 'id, famiglia, indirizzo, etichetta, stato';

export function repoVerifica(c: SupabaseClient): RepoVerifica {
  return {
    async leggiNonce(id) {
      const r = await c.from('nonce_firma').select('id, utente, famiglia, indirizzo, messaggio, scade, usato_il').eq('id', id).maybeSingle();
      const riga = dati<Record<string, string | null> | null>(r);
      if (!riga) return null;
      return {
        id: riga.id!,
        utente: riga.utente!,
        famiglia: riga.famiglia as 'solana' | 'evm',
        indirizzo: riga.indirizzo!,
        messaggio: riga.messaggio!,
        scade: riga.scade!,
        usatoIl: riga.usato_il ?? null,
      };
    },
    async segnaUsato(id, ora) {
      const r = await c.from('nonce_firma').update({ usato_il: ora }).eq('id', id).is('usato_il', null).select('id');
      return (dati<{ id: string }[]>(r) ?? []).length === 1;
    },
    async salvaVerificato(w) {
      const esistente = dati<{ id: string } | null>(
        await c.from('wallet_utente').select('id').eq('utente', w.utente).eq('famiglia', w.famiglia).eq('indirizzo', w.indirizzo).maybeSingle(),
      );
      if (esistente) {
        const modifiche = w.etichetta === null ? { stato: 'verificato' } : { stato: 'verificato', etichetta: w.etichetta };
        return dati<WalletSalvato>(await c.from('wallet_utente').update(modifiche).eq('id', esistente.id).select(COLONNE_WALLET).single());
      }
      return dati<WalletSalvato>(await c.from('wallet_utente').insert({ ...w, stato: 'verificato' }).select(COLONNE_WALLET).single());
    },
  };
}

// ───────────── Dati pubblici ─────────────

export function leggiRegistro(c: SupabaseClient): () => Promise<IndirizzoPiattaforma[]> {
  return async () => {
    const righe = await tutteLePagine<Record<string, string | null>>((da, a) =>
      c.from('indirizzi_piattaforma').select('piattaforma, chain, indirizzo, ruolo, valido_da, valido_a, fonte').order('id').range(da, a),
    );
    return righe.map((r) => ({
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

export function carteDaCertificato(c: SupabaseClient): (grader: 'PSA', numero: string) => Promise<CartaCertificato[]> {
  return async (grader, numero) =>
    dati<CartaCertificato[]>(
      await c.from('carte').select('id, piattaforma, nome, voto').eq('grader', grader).eq('certificato', numero).order('id').limit(50),
    ) ?? [];
}

/** Richiede la tabella cache_psa (SQL in docs/API.md); se manca, il gestore prosegue senza cache. */
export function cachePsa(c: SupabaseClient): CachePsa {
  return {
    async leggi(numero) {
      const riga = dati<{ certificato: Certificato | null; letto_il: string } | null>(
        await c.from('cache_psa').select('certificato, letto_il').eq('numero', numero).maybeSingle(),
      );
      return riga ? { certificato: riga.certificato, lettoIl: riga.letto_il } : null;
    },
    async salva(numero, certificato, lettoIl) {
      dati(await c.from('cache_psa').upsert({ numero, certificato, letto_il: lettoIl }, { onConflict: 'numero' }));
    },
  };
}

// ───────────── Abbonamenti ─────────────

export function repoAbbonamenti(c: SupabaseClient): RepoAbbonamenti {
  return {
    async leggi(utente) {
      const r = dati<Record<string, unknown> | null>(
        await c.from('abbonamenti')
          .select('stato, intervallo, scadenza, prova_fino, prova_usata, stripe_customer, stripe_subscription')
          .eq('utente', utente)
          .maybeSingle(),
      );
      if (!r) return null;
      return {
        stato: (r.stato as string | null) ?? null,
        intervallo: (r.intervallo as Abbonamento['intervallo']) ?? null,
        scadenza: (r.scadenza as string | null) ?? null,
        provaFino: (r.prova_fino as string | null) ?? null,
        provaUsata: r.prova_usata === true,
        stripeCustomer: (r.stripe_customer as string | null) ?? null,
        stripeSubscription: (r.stripe_subscription as string | null) ?? null,
      };
    },
    async salvaCliente(utente, cliente) {
      dati(await c.from('abbonamenti').upsert({ utente, stripe_customer: cliente, aggiornato: new Date().toISOString() }, { onConflict: 'utente' }));
    },
  };
}

export function repoWebhook(c: SupabaseClient): RepoWebhook {
  const abbonamenti = repoAbbonamenti(c);
  return {
    async utenteDaCliente(cliente) {
      const r = dati<{ utente: string } | null>(await c.from('abbonamenti').select('utente').eq('stripe_customer', cliente).maybeSingle());
      return r?.utente ?? null;
    },
    async aggiornaAbbonamento(utente, d) {
      const riga: Record<string, unknown> = {
        utente,
        stato: d.stato,
        intervallo: d.intervallo,
        scadenza: d.scadenza,
        stripe_customer: d.stripeCustomer,
        stripe_subscription: d.stripeSubscription,
        aggiornato: new Date().toISOString(),
      };
      // La prova usata non torna mai indietro: si scrive solo quando è vera.
      if (d.provaUsata) riga.prova_usata = true;
      dati(await c.from('abbonamenti').upsert(riga, { onConflict: 'utente' }));
    },
    salvaCliente: abbonamenti.salvaCliente,
  };
}

export function eliminaUtente(c: SupabaseClient): (id: string) => Promise<void> {
  return async (id) => {
    const { error } = await c.auth.admin.deleteUser(id);
    if (error) throw new Error(`Eliminazione dell'utente non riuscita (${error.status ?? 'sconosciuto'})`);
  };
}

// ───────────── Avvisi e push ─────────────

async function iscrizioniPush(c: SupabaseClient, utente: string): Promise<IscrizionePush[]> {
  return dati<IscrizionePush[]>(await c.from('iscrizioni_push').select('id, endpoint, p256dh, auth').eq('utente', utente)) ?? [];
}

async function eliminaIscrizione(c: SupabaseClient, id: string): Promise<void> {
  dati(await c.from('iscrizioni_push').delete().eq('id', id));
}

export function repoAvvisi(c: SupabaseClient): RepoAvvisi {
  return {
    async limitiAttivi() {
      const righe = await tutteLePagine<Record<string, unknown>>((da, a) =>
        c.from('limiti').select('id, utente, periodo, piattaforma, importo_eur, canale, attivo, ultimo_avviso').eq('attivo', true).order('id').range(da, a),
      );
      return righe.map((r): LimiteAttivo => ({
        id: r.id as string,
        utente: r.utente as string,
        periodo: r.periodo as LimiteAttivo['periodo'],
        piattaforma: (r.piattaforma as LimiteAttivo['piattaforma']) ?? null,
        importoEur: Number(r.importo_eur),
        canale: r.canale as LimiteAttivo['canale'],
        attivo: r.attivo === true,
        ultimoAvviso: (r.ultimo_avviso as string | null) ?? null,
      }));
    },
    async walletDegliUtenti(utenti) {
      const risultati = await Promise.all(
        aBlocchi(utenti).map((blocco) => c.from('wallet_utente').select('utente, indirizzo').in('utente', blocco).then(dati<{ utente: string; indirizzo: string }[]>)),
      );
      return risultati.flat();
    },
    async acquistiDal(indirizzi, dal) {
      const blocchi = await Promise.all(
        aBlocchi(indirizzi).map((blocco) =>
          tutteLePagine<Record<string, unknown>>((da, a) =>
            c.from('movimenti')
              .select('chain, tx, indice_evento, data, wallet, piattaforma, tipo, importo_micro, token, stimato')
              .in('wallet', blocco)
              .eq('tipo', 'acquisto_pack')
              .gte('data', dal.toISOString())
              .order('id')
              .range(da, a),
          ),
        ),
      );
      return blocchi.flat().map((r): Movimento => ({
        chain: r.chain as Movimento['chain'],
        tx: r.tx as string,
        indiceEvento: Number(r.indice_evento),
        data: r.data as string,
        wallet: r.wallet as string,
        piattaforma: r.piattaforma as Movimento['piattaforma'],
        tipo: r.tipo as Movimento['tipo'],
        importoMicro: Number(r.importo_micro),
        token: r.token as string,
        stimato: r.stimato === true,
      }));
    },
    async cambiDal(dal) {
      const giorno = dal.toISOString().slice(0, 10);
      let righe = dati<{ giorno: string; eur_per_usd: number | string }[]>(
        await c.from('cambi_eur').select('giorno, eur_per_usd').gte('giorno', giorno).order('giorno'),
      ) ?? [];
      if (righe.length === 0) {
        // Nessun cambio recente: si usa l'ultimo disponibile.
        righe = dati<{ giorno: string; eur_per_usd: number | string }[]>(
          await c.from('cambi_eur').select('giorno, eur_per_usd').order('giorno', { ascending: false }).limit(1),
        ) ?? [];
      }
      return new Map(righe.map((r) => [r.giorno, Number(r.eur_per_usd)])) as TabellaCambi;
    },
    async preferenze(utenti) {
      const risultati = await Promise.all(
        aBlocchi(utenti).map((blocco) =>
          c.from('preferenze').select('utente, lingua, consenso_email, consenso_push').in('utente', blocco)
            .then(dati<{ utente: string; lingua: Lingua; consenso_email: boolean; consenso_push: boolean }[]>),
        ),
      );
      return new Map(
        risultati.flat().map((p): [string, Preferenze] => [p.utente, { lingua: p.lingua, consensoEmail: p.consenso_email, consensoPush: p.consenso_push }]),
      );
    },
    async emailUtente(utente) {
      const { data, error } = await c.auth.admin.getUserById(utente);
      if (error) throw new Error(`Lettura dell'utente non riuscita (${error.status ?? 'sconosciuto'})`);
      return data.user?.email ?? null;
    },
    iscrizioniPush: (utente) => iscrizioniPush(c, utente),
    eliminaIscrizione: (id) => eliminaIscrizione(c, id),
    async segnaAvvisato(limite, quando) {
      dati(await c.from('limiti').update({ ultimo_avviso: quando }).eq('id', limite));
    },
  };
}

export function repoPushProva(c: SupabaseClient): RepoPushProva {
  return {
    iscrizioniPush: (utente) => iscrizioniPush(c, utente),
    eliminaIscrizione: (id) => eliminaIscrizione(c, id),
    async lingua(utente) {
      const r = dati<{ lingua: Lingua } | null>(await c.from('preferenze').select('lingua').eq('utente', utente).maybeSingle());
      return r?.lingua ?? 'it';
    },
  };
}
