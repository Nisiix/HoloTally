/**
 * Dati degli avvisi su carte e pack seguiti (solo lato server: li usa il Cron Trigger, mai una rotta
 * dell'utente). Rilevano gli eventi dalle righe che l'indicizzatore ha già scritto in D1 e segnano gli
 * eventi notificati con un confronto-e-scambio (compare-and-swap), così lo stesso evento non parte due volte.
 *
 * Indicatori per riga di carte_seguite / pack_seguiti (0004_seguiti_e_ritiro.sql):
 * - `ultimo_passaggio_visto`: id dell'ultimo passaggio di mano già notificato;
 * - `ultima_versione_vista`: id della versione delle regole già notificata;
 * - `differenza_avvisata`: 1 se la differenza di prezzo sopra la soglia è già stata notificata.
 */
import type { Lingua, Piano, Piattaforma, TipoMovimento } from '@holotally/core';
import { elencoJson } from './comune.ts';

// ───────── Passaggi delle carte seguite ─────────

export interface EventoCartaSeguita {
  utente: string;
  cartaId: number;
  /** Indicatore attuale e nuovo valore (id dell'ultimo passaggio della carta). */
  visto: number;
  ultimo: number;
  /** Passaggi nuovi dall'ultimo avviso. */
  numero: number;
  nome: string | null;
  /** Il passaggio nuovo più recente. */
  tipo: TipoMovimento;
  piattaforma: Piattaforma | null;
  prezzoMicro: number | null;
  data: string;
}

/** Carte seguite con passaggi di mano successivi all'ultimo notificato, al massimo `limite`. */
export async function eventiCarteSeguite(db: D1Database, limite: number): Promise<EventoCartaSeguita[]> {
  const { results } = await db
    .prepare(
      `with nuovi as (
         select cs.utente, cs.carta_id, cs.ultimo_passaggio_visto as visto,
                (select max(p.id) from passaggi_carta p where p.carta_id = cs.carta_id) as ultimo,
                (select count(*) from passaggi_carta p where p.carta_id = cs.carta_id and p.id > cs.ultimo_passaggio_visto) as numero,
                (select p.id from passaggi_carta p where p.carta_id = cs.carta_id and p.id > cs.ultimo_passaggio_visto
                  order by p.data desc, p.indice_evento desc, p.id desc limit 1) as recente
         from carte_seguite cs
         where exists (select 1 from passaggi_carta p where p.carta_id = cs.carta_id and p.id > cs.ultimo_passaggio_visto)
         order by cs.utente, cs.carta_id
         limit ?1
       )
       select n.utente, n.carta_id, n.visto, n.ultimo, n.numero, c.nome, p.tipo, p.piattaforma, p.prezzo_micro, p.data
       from nuovi n join carte c on c.id = n.carta_id join passaggi_carta p on p.id = n.recente
       order by n.utente, n.carta_id`,
    )
    .bind(limite)
    .all<Record<string, unknown>>();
  return results.map((r) => ({
    utente: r.utente as string,
    cartaId: Number(r.carta_id),
    visto: Number(r.visto),
    ultimo: Number(r.ultimo),
    numero: Number(r.numero),
    nome: (r.nome as string | null) ?? null,
    tipo: r.tipo as TipoMovimento,
    piattaforma: (r.piattaforma as Piattaforma | null) ?? null,
    prezzoMicro: r.prezzo_micro === null ? null : Number(r.prezzo_micro),
    data: r.data as string,
  }));
}

// ───────── Versioni delle regole dei pack seguiti ─────────

export interface VersioneRegolePack {
  id: number;
  prezzoMicro: number | null;
  quotaBuyback: number | null;
  finestraBuyback: string | null;
  distribuzione: unknown;
}

export interface EventoPackSeguito {
  utente: string;
  piattaforma: Piattaforma;
  packSlug: string;
  /** Versione già vista (null se il pack non aveva versioni) e versione attuale. */
  vista: number | null;
  attuale: number;
  nome: string;
  lettoIl: string;
  nuova: VersioneRegolePack;
  /** La versione già vista, se esiste ancora. */
  precedente: VersioneRegolePack | null;
}

function versione(id: unknown, prezzo: unknown, quota: unknown, finestra: unknown, distribuzione: unknown): VersioneRegolePack {
  return {
    id: Number(id),
    prezzoMicro: prezzo === null ? null : Number(prezzo),
    quotaBuyback: quota === null ? null : Number(quota),
    finestraBuyback: (finestra as string | null) ?? null,
    distribuzione: typeof distribuzione === 'string' ? (JSON.parse(distribuzione) as unknown) : null,
  };
}

/** Pack seguiti la cui versione attuale delle regole è diversa da quella già vista, al massimo `limite`. */
export async function eventiPackSeguiti(db: D1Database, limite: number): Promise<EventoPackSeguito[]> {
  const { results } = await db
    .prepare(
      `with attuali as (
         select ps.utente, ps.piattaforma, ps.pack_slug, ps.ultima_versione_vista as vista,
                (select x.id from regole_pack x where x.piattaforma = ps.piattaforma and x.pack_slug = ps.pack_slug
                  order by x.letto_il desc, x.id desc limit 1) as attuale
         from pack_seguiti ps
       )
       select a.utente, a.piattaforma, a.pack_slug, a.vista, a.attuale, n.nome, n.letto_il,
              n.prezzo_micro, n.quota_buyback, n.finestra_buyback, n.distribuzione,
              v.id as v_id, v.prezzo_micro as v_prezzo, v.quota_buyback as v_quota, v.finestra_buyback as v_finestra,
              v.distribuzione as v_distribuzione
       from attuali a
       join regole_pack n on n.id = a.attuale
       left join regole_pack v on v.id = a.vista
       where a.attuale is not a.vista
       order by a.utente, a.piattaforma, a.pack_slug
       limit ?1`,
    )
    .bind(limite)
    .all<Record<string, unknown>>();
  return results.map((r) => ({
    utente: r.utente as string,
    piattaforma: r.piattaforma as Piattaforma,
    packSlug: r.pack_slug as string,
    vista: r.vista === null ? null : Number(r.vista),
    attuale: Number(r.attuale),
    nome: r.nome as string,
    lettoIl: r.letto_il as string,
    nuova: versione(r.attuale, r.prezzo_micro, r.quota_buyback, r.finestra_buyback, r.distribuzione),
    precedente: r.v_id === null ? null : versione(r.v_id, r.v_prezzo, r.v_quota, r.v_finestra, r.v_distribuzione),
  }));
}

// ───────── Differenze di prezzo delle carte seguite ─────────

export interface CartaConSoglia {
  utente: string;
  cartaId: number;
  nome: string | null;
  sogliaPct: number;
  avvisata: boolean;
}

/**
 * Carte seguite da utenti Pro con l'avviso sulla differenza di prezzo acceso e un certificato (senza
 * certificato non c'è confronto tra piattaforme): una finestra di `lotto` righe che parte da `inizio`
 * e ricomincia dall'inizio, così a ogni giro si valuta una parte diversa e in più giri tutte.
 */
export async function carteConSoglia(db: D1Database, lotto: number, inizio: number): Promise<CartaConSoglia[]> {
  const { results } = await db
    .prepare(
      `select utente, carta_id, nome, soglia_differenza_pct, differenza_avvisata from (
         select cs.utente, cs.carta_id, c.nome, cs.soglia_differenza_pct, cs.differenza_avvisata,
                row_number() over (order by cs.utente, cs.carta_id) - 1 as posizione,
                count(*) over () as totale
         from carte_seguite cs
         join carte c on c.id = cs.carta_id
         join piano_utenti pu on pu.user_id = cs.utente and pu.piano = 'pro'
         where cs.soglia_differenza_pct is not null and c.grader is not null and c.certificato is not null
       )
       order by (posizione - (?2 % totale) + totale) % totale
       limit ?1`,
    )
    .bind(lotto, Math.max(0, Math.trunc(inizio)))
    .all<Record<string, unknown>>();
  return results.map((r) => ({
    utente: r.utente as string,
    cartaId: Number(r.carta_id),
    nome: (r.nome as string | null) ?? null,
    sogliaPct: Number(r.soglia_differenza_pct),
    avvisata: r.differenza_avvisata === 1,
  }));
}

// ───────── Destinatari ─────────

export interface DestinatarioAvvisi {
  utente: string;
  piano: Piano;
  email: string | null;
  lingua: Lingua;
  consensoEmail: boolean;
  consensoPush: boolean;
}

/** Piano, email e preferenze degli utenti indicati (preferenze predefinite: nessun consenso). */
export async function destinatari(db: D1Database, utenti: readonly string[]): Promise<Map<string, DestinatarioAvvisi>> {
  if (utenti.length === 0) return new Map();
  const { results } = await db
    .prepare(
      `select u.id, u.email, coalesce(pu.piano, 'free') as piano, coalesce(p.lingua, 'it') as lingua,
              coalesce(p.consenso_email, 0) as consenso_email, coalesce(p.consenso_push, 0) as consenso_push
       from "user" u
       left join preferenze p on p.utente = u.id
       left join piano_utenti pu on pu.user_id = u.id
       where u.id in (select value from json_each(?1))`,
    )
    .bind(elencoJson(utenti))
    .all<Record<string, unknown>>();
  return new Map(
    results.map((r): [string, DestinatarioAvvisi] => [
      r.id as string,
      {
        utente: r.id as string,
        piano: r.piano === 'pro' ? 'pro' : 'free',
        email: (r.email as string | null) ?? null,
        lingua: r.lingua === 'en' ? 'en' : 'it',
        consensoEmail: r.consenso_email === 1,
        consensoPush: r.consenso_push === 1,
      },
    ]),
  );
}

export interface IscrizioneDiUtente {
  id: string;
  utente: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function iscrizioniDegliUtenti(db: D1Database, utenti: readonly string[]): Promise<IscrizioneDiUtente[]> {
  if (utenti.length === 0) return [];
  const { results } = await db
    .prepare(
      `select id, utente, endpoint, p256dh, auth from iscrizioni_push
       where utente in (select value from json_each(?1)) order by utente, creato, rowid`,
    )
    .bind(elencoJson(utenti))
    .all<IscrizioneDiUtente>();
  return results;
}

export async function eliminaIscrizionePush(db: D1Database, id: string): Promise<void> {
  await db.prepare('delete from iscrizioni_push where id = ?1').bind(id).run();
}

// ───────── Segnatura degli eventi (compare-and-swap) ─────────

export interface SegnaCarta {
  utente: string;
  cartaId: number;
  da: number;
  a: number;
}

export interface SegnaPack {
  utente: string;
  piattaforma: Piattaforma;
  packSlug: string;
  da: number | null;
  a: number | null;
}

export interface SegnaDifferenza {
  utente: string;
  cartaId: number;
  da: boolean;
  a: boolean;
}

export interface Segnature {
  carte: SegnaCarta[];
  pack: SegnaPack[];
  differenze: SegnaDifferenza[];
}

export const chiaveCarta = (utente: string, cartaId: number) => `c|${utente}|${cartaId}`;
export const chiavePack = (utente: string, piattaforma: string, packSlug: string) => `p|${utente}|${piattaforma}|${packSlug}`;
export const chiaveDifferenza = (utente: string, cartaId: number) => `d|${utente}|${cartaId}`;

/**
 * Porta gli indicatori da `da` ad `a` solo se valgono ancora `da` (un altro giro non li ha già mossi),
 * in un unico batch di al massimo tre istruzioni. Restituisce le chiavi delle righe effettivamente segnate:
 * solo per queste si invia l'avviso. Con `da` e `a` scambiati annulla una segnatura.
 */
export async function segnaEventi(db: D1Database, s: Segnature): Promise<Set<string>> {
  const istruzioni: D1PreparedStatement[] = [];
  const tipi: ('c' | 'p' | 'd')[] = [];
  if (s.carte.length) {
    tipi.push('c');
    istruzioni.push(
      db
        .prepare(
          `update carte_seguite as cs set ultimo_passaggio_visto = j.value ->> 'a'
           from json_each(?1) as j
           where cs.utente = j.value ->> 'u' and cs.carta_id = j.value ->> 'c' and cs.ultimo_passaggio_visto = j.value ->> 'da'
           returning utente, carta_id`,
        )
        .bind(JSON.stringify(s.carte.map((x) => ({ u: x.utente, c: x.cartaId, da: x.da, a: x.a })))),
    );
  }
  if (s.pack.length) {
    tipi.push('p');
    istruzioni.push(
      db
        .prepare(
          `update pack_seguiti as ps set ultima_versione_vista = j.value ->> 'a'
           from json_each(?1) as j
           where ps.utente = j.value ->> 'u' and ps.piattaforma = j.value ->> 'p' and ps.pack_slug = j.value ->> 's'
             and ps.ultima_versione_vista is (j.value ->> 'da')
           returning utente, piattaforma, pack_slug`,
        )
        .bind(JSON.stringify(s.pack.map((x) => ({ u: x.utente, p: x.piattaforma, s: x.packSlug, da: x.da, a: x.a })))),
    );
  }
  if (s.differenze.length) {
    tipi.push('d');
    istruzioni.push(
      db
        .prepare(
          `update carte_seguite as cs set differenza_avvisata = j.value ->> 'a'
           from json_each(?1) as j
           where cs.utente = j.value ->> 'u' and cs.carta_id = j.value ->> 'c' and cs.differenza_avvisata = j.value ->> 'da'
           returning utente, carta_id`,
        )
        .bind(JSON.stringify(s.differenze.map((x) => ({ u: x.utente, c: x.cartaId, da: x.da ? 1 : 0, a: x.a ? 1 : 0 })))),
    );
  }
  const segnate = new Set<string>();
  if (istruzioni.length === 0) return segnate;
  const risultati = await db.batch<Record<string, unknown>>(istruzioni);
  risultati.forEach((r, i) => {
    for (const riga of r.results ?? []) {
      const utente = riga.utente as string;
      if (tipi[i] === 'c') segnate.add(chiaveCarta(utente, Number(riga.carta_id)));
      else if (tipi[i] === 'p') segnate.add(chiavePack(utente, riga.piattaforma as string, riga.pack_slug as string));
      else segnate.add(chiaveDifferenza(utente, Number(riga.carta_id)));
    }
  });
  return segnate;
}
