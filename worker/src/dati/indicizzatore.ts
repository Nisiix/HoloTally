/**
 * Operazioni dell'indicizzatore (GitHub Actions) su D1, esposte da /api/interno/indicizzatore.
 * Stesso comportamento di indexer/src/repository/supabase.ts: scritture idempotenti sulle chiavi
 * univoche dello schema. Le scritture a lotti passano un solo parametro JSON letto con json_each
 * (D1 accetta al massimo 100 parametri per istruzione) e vanno in un unico batch atomico.
 */
import type { Chain, IndirizzoPiattaforma, Movimento, Piano, Piattaforma } from '@holotally/core';
import { separaRifCarta } from '../../../indexer/src/carte-rif.ts';
import { passaggioDaMovimento } from '../../../indexer/src/repository/passaggi.ts';
import type {
  CambioGiorno,
  CartaDaAggiornare,
  ControlloTotale,
  DatiCarta,
  NuovaRegola,
  SorgenteRegole,
  StatoIndirizzo,
} from '../../../indexer/src/repository/tipi.ts';
import { istante, istanteOpzionale } from './comune.ts';

// ───────── Registro ─────────

export async function salvaIndirizzi(db: D1Database, voci: readonly IndirizzoPiattaforma[]): Promise<void> {
  if (voci.length === 0) return;
  const righe = voci.map((v) => ({ p: v.piattaforma, c: v.chain, i: v.indirizzo, r: v.ruolo, da: v.validoDa, a: v.validoA, f: v.fonte }));
  await db
    .prepare(
      `insert into indirizzi_piattaforma (piattaforma, chain, indirizzo, ruolo, valido_da, valido_a, fonte)
       select j.value ->> 'p', j.value ->> 'c', j.value ->> 'i', j.value ->> 'r', j.value ->> 'da', j.value ->> 'a', j.value ->> 'f'
       from json_each(?1) j where true
       on conflict (piattaforma, chain, indirizzo, ruolo) do nothing`,
    )
    .bind(JSON.stringify(righe))
    .run();
}

// ───────── Movimenti, carte e passaggi ─────────

/**
 * Upsert dei movimenti con le carte e i passaggi collegati, in un solo batch:
 * 1) carte nuove (ignorando quelle presenti); 2) movimenti con l'id della carta; 3) passaggi.
 */
export async function salvaMovimenti(db: D1Database, movimenti: readonly Movimento[]): Promise<number> {
  if (movimenti.length === 0) return 0;
  const carte = new Map<string, { p: Piattaforma; c: Chain; k: string; t: string }>();
  const righe = movimenti.map((m) => {
    let contratto: string | null = null;
    let tokenId: string | null = null;
    if (m.cartaRif) {
      ({ contratto, tokenId } = separaRifCarta(m.chain, m.cartaRif));
      carte.set(`${m.chain}|${contratto}|${tokenId}`, { p: m.piattaforma, c: m.chain, k: contratto, t: tokenId });
    }
    return {
      c: m.chain, tx: m.tx, ie: m.indiceEvento, d: istante(m.data), w: m.wallet, p: m.piattaforma, ti: m.tipo,
      im: m.importoMicro, to: m.token, s: m.stimato ? 1 : 0, k: contratto, t: tokenId, cp: m.controparte ?? null,
    };
  });
  const passaggi = new Map<string, Record<string, unknown>>();
  for (const m of movimenti) {
    const p = passaggioDaMovimento(m);
    if (!p || !m.cartaRif) continue;
    const { contratto, tokenId } = separaRifCarta(m.chain, m.cartaRif);
    passaggi.set(`${m.chain}|${contratto}|${tokenId}|${p.tx}|${p.indiceEvento}`, {
      c: p.chain, k: contratto, t: tokenId, tx: p.tx, ie: p.indiceEvento, d: istante(p.data), da: p.da, a: p.a, ti: p.tipo,
      p: p.piattaforma, pr: p.prezzoMicro,
    });
  }

  const istruzioni: D1PreparedStatement[] = [];
  if (carte.size) {
    istruzioni.push(
      db
        .prepare(
          `insert into carte (piattaforma, chain, contratto, token_id)
           select j.value ->> 'p', j.value ->> 'c', j.value ->> 'k', j.value ->> 't' from json_each(?1) j where true
           on conflict (chain, contratto, token_id) do nothing`,
        )
        .bind(JSON.stringify([...carte.values()])),
    );
  }
  istruzioni.push(
    db
      .prepare(
        `insert into movimenti (chain, tx, indice_evento, data, wallet, piattaforma, tipo, importo_micro, token, stimato, carta_id, controparte)
         select j.value ->> 'c', j.value ->> 'tx', j.value ->> 'ie', j.value ->> 'd', j.value ->> 'w', j.value ->> 'p', j.value ->> 'ti',
                j.value ->> 'im', j.value ->> 'to', j.value ->> 's',
                (select ca.id from carte ca where ca.chain = j.value ->> 'c' and ca.contratto = j.value ->> 'k' and ca.token_id = j.value ->> 't'),
                j.value ->> 'cp'
         from json_each(?1) j where true
         on conflict (chain, tx, indice_evento, wallet) do update set
           data = excluded.data, piattaforma = excluded.piattaforma, tipo = excluded.tipo, importo_micro = excluded.importo_micro,
           token = excluded.token, stimato = excluded.stimato, carta_id = excluded.carta_id, controparte = excluded.controparte`,
      )
      .bind(JSON.stringify(righe)),
  );
  if (passaggi.size) {
    istruzioni.push(
      db
        .prepare(
          `insert into passaggi_carta (carta_id, chain, tx, indice_evento, data, da, a, tipo, piattaforma, prezzo_micro)
           select ca.id, j.value ->> 'c', j.value ->> 'tx', j.value ->> 'ie', j.value ->> 'd', j.value ->> 'da', j.value ->> 'a',
                  j.value ->> 'ti', j.value ->> 'p', j.value ->> 'pr'
           from json_each(?1) j
           join carte ca on ca.chain = j.value ->> 'c' and ca.contratto = j.value ->> 'k' and ca.token_id = j.value ->> 't'
           where true
           on conflict (carta_id, chain, tx, indice_evento) do update set
             data = excluded.data, da = excluded.da, a = excluded.a, tipo = excluded.tipo,
             piattaforma = excluded.piattaforma, prezzo_micro = excluded.prezzo_micro`,
        )
        .bind(JSON.stringify([...passaggi.values()])),
    );
  }
  await db.batch(istruzioni);
  return movimenti.length;
}

export async function haAcquistiPack(db: D1Database, wallet: string, piattaforma: Piattaforma): Promise<boolean> {
  const r = await db
    .prepare(`select 1 as si from movimenti where wallet = ?1 and piattaforma = ?2 and tipo = 'acquisto_pack' limit 1`)
    .bind(wallet, piattaforma)
    .first<number>('si');
  return r === 1;
}

// ───────── Stato dell'indicizzatore ─────────

interface RigaStato {
  chain: Chain;
  indirizzo: string;
  ultimo_cursore: string | null;
  storico_completo: number;
  ultima_lettura: string | null;
  prossima_lettura: string;
  errori_consecutivi: number;
  ultimo_errore: string | null;
}

export async function statiDaLeggere(db: D1Database, ora: Date, limite: number, chain: readonly Chain[]): Promise<StatoIndirizzo[]> {
  if (chain.length === 0) return [];
  const { results } = await db
    .prepare(
      `select * from stato_indicizzatore
       where prossima_lettura <= ?1 and chain in (select value from json_each(?2))
       order by prossima_lettura limit ?3`,
    )
    .bind(istante(ora), JSON.stringify([...new Set(chain)]), limite)
    .all<RigaStato>();
  return results.map((r) => ({
    chain: r.chain,
    indirizzo: r.indirizzo,
    ultimoCursore: r.ultimo_cursore,
    storicoCompleto: r.storico_completo === 1,
    ultimaLettura: r.ultima_lettura,
    prossimaLettura: r.prossima_lettura,
    erroriConsecutivi: r.errori_consecutivi,
    ultimoErrore: r.ultimo_errore,
  }));
}

/** Aggiorna gli stati indicati (solo righe esistenti, come l'update di Supabase). Restituisce quanti. */
export async function aggiornaStati(db: D1Database, stati: readonly StatoIndirizzo[]): Promise<number> {
  if (stati.length === 0) return 0;
  const righe = stati.map((s) => ({
    c: s.chain, i: s.indirizzo, uc: s.ultimoCursore, sc: s.storicoCompleto ? 1 : 0, ul: istanteOpzionale(s.ultimaLettura),
    pl: istante(s.prossimaLettura), ec: s.erroriConsecutivi, ue: s.ultimoErrore,
  }));
  const r = await db
    .prepare(
      `update stato_indicizzatore as s set
         ultimo_cursore = n.value ->> 'uc', storico_completo = n.value ->> 'sc', ultima_lettura = n.value ->> 'ul',
         prossima_lettura = n.value ->> 'pl', errori_consecutivi = n.value ->> 'ec', ultimo_errore = n.value ->> 'ue'
       from json_each(?1) as n
       where s.chain = n.value ->> 'c' and s.indirizzo = n.value ->> 'i'`,
    )
    .bind(JSON.stringify(righe))
    .run();
  return r.meta.changes;
}

/**
 * Piano migliore tra gli utenti che seguono ogni indirizzo (null se nessuno lo segue), nello
 * stesso ordine della richiesta. Il piano viene dalla vista piano_utenti.
 */
export async function pianiMigliori(db: D1Database, indirizzi: readonly { chain: Chain; indirizzo: string }[]): Promise<(Piano | null)[]> {
  if (indirizzi.length === 0) return [];
  const { results } = await db
    .prepare(
      `select j.key as posizione,
              max(case p.piano when 'pro' then 2 when 'free' then 1 end) as livello
       from json_each(?1) j
       left join wallet_utente w
         on w.famiglia = case when j.value ->> 'c' = 'solana' then 'solana' else 'evm' end
        and w.indirizzo = j.value ->> 'i'
       left join piano_utenti p on p.user_id = w.utente
       group by j.key`,
    )
    .bind(JSON.stringify(indirizzi.map((x) => ({ c: x.chain, i: x.indirizzo }))))
    .all<{ posizione: number; livello: number | null }>();
  const livelli = new Map(results.map((r) => [Number(r.posizione), r.livello]));
  return indirizzi.map((_, i) => {
    const l = livelli.get(i);
    return l === 2 ? 'pro' : l === 1 ? 'free' : null;
  });
}

// ───────── Impostazioni ─────────

export async function leggiImpostazione(db: D1Database, chiave: string): Promise<unknown> {
  const v = await db.prepare('select valore from impostazioni where chiave = ?1').bind(chiave).first<string>('valore');
  return v === null ? null : JSON.parse(v);
}

export async function scriviImpostazione(db: D1Database, chiave: string, valore: unknown, ora: Date): Promise<void> {
  await db
    .prepare(
      `insert into impostazioni (chiave, valore, aggiornato) values (?1, ?2, ?3)
       on conflict (chiave) do update set valore = excluded.valore, aggiornato = excluded.aggiornato`,
    )
    .bind(chiave, JSON.stringify(valore ?? null), istante(ora))
    .run();
}

// ───────── Cambi ─────────

export async function ultimoGiornoCambio(db: D1Database): Promise<string | null> {
  return db.prepare('select giorno from cambi_eur order by giorno desc limit 1').first<string>('giorno');
}

export async function salvaCambi(db: D1Database, cambi: readonly CambioGiorno[]): Promise<void> {
  if (cambi.length === 0) return;
  await db
    .prepare(
      `insert into cambi_eur (giorno, eur_per_usd, fonte)
       select j.value ->> 'g', j.value ->> 'e', j.value ->> 'f' from json_each(?1) j where true
       on conflict (giorno) do update set eur_per_usd = excluded.eur_per_usd, fonte = excluded.fonte`,
    )
    .bind(JSON.stringify(cambi.map((c) => ({ g: c.giorno, e: c.eurPerUsd, f: c.fonte }))))
    .run();
}

// ───────── Controllo dei totali ─────────

export async function totaleAcquistiGiorno(db: D1Database, giorno: string, piattaforma: Piattaforma): Promise<number> {
  const inizio = new Date(`${giorno}T00:00:00Z`);
  const fine = new Date(inizio.getTime() + 86_400_000);
  const totale = await db
    .prepare(
      `select coalesce(sum(importo_micro), 0) as totale from movimenti
       where piattaforma = ?1 and tipo = 'acquisto_pack' and stimato = 0 and data >= ?2 and data < ?3`,
    )
    .bind(piattaforma, inizio.toISOString(), fine.toISOString())
    .first<number>('totale');
  return Number(totale ?? 0);
}

export async function salvaControlli(db: D1Database, controlli: readonly ControlloTotale[]): Promise<void> {
  if (controlli.length === 0) return;
  await db
    .prepare(
      `insert into controlli_totali (giorno, piattaforma, totale_indice_micro, totale_defillama_usd, scarto_quota, allarme)
       select j.value ->> 'g', j.value ->> 'p', j.value ->> 'ti', j.value ->> 'td', j.value ->> 'sq', j.value ->> 'al'
       from json_each(?1) j where true
       on conflict (giorno, piattaforma) do update set totale_indice_micro = excluded.totale_indice_micro,
         totale_defillama_usd = excluded.totale_defillama_usd, scarto_quota = excluded.scarto_quota, allarme = excluded.allarme`,
    )
    .bind(
      JSON.stringify(
        controlli.map((c) => ({
          g: c.giorno, p: c.piattaforma, ti: c.totaleIndiceMicro, td: c.totaleDefillamaUsd, sq: c.scartoQuota, al: c.allarme ? 1 : 0,
        })),
      ),
    )
    .run();
}

// ───────── Regole dei pack ─────────

export async function sorgentiAttive(db: D1Database): Promise<SorgenteRegole[]> {
  const { results } = await db
    .prepare('select url, piattaforma, pack_slug, ultima_lettura from sorgenti_regole where attiva = 1 order by url')
    .all<{ url: string; piattaforma: Piattaforma; pack_slug: string; ultima_lettura: string | null }>();
  return results.map((r) => ({ url: r.url, piattaforma: r.piattaforma, packSlug: r.pack_slug, ultimaLettura: r.ultima_lettura }));
}

export async function ultimoHash(db: D1Database, piattaforma: Piattaforma, packSlug: string): Promise<string | null> {
  return db
    .prepare('select hash from regole_pack where piattaforma = ?1 and pack_slug = ?2 order by letto_il desc, id desc limit 1')
    .bind(piattaforma, packSlug)
    .first<string>('hash');
}

export async function inserisciRegola(db: D1Database, r: NuovaRegola): Promise<void> {
  await db
    .prepare(
      `insert into regole_pack (piattaforma, pack_slug, nome, url_fonte, letto_il, prezzo_micro, hash)
       values (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       on conflict (piattaforma, pack_slug, hash) do update set nome = excluded.nome, url_fonte = excluded.url_fonte,
         letto_il = excluded.letto_il, prezzo_micro = excluded.prezzo_micro`,
    )
    .bind(r.piattaforma, r.packSlug, r.nome, r.urlFonte, istante(r.lettoIl), r.prezzoMicro, r.hash)
    .run();
}

export async function segnaLettura(db: D1Database, url: string, ora: Date): Promise<void> {
  await db.prepare('update sorgenti_regole set ultima_lettura = ?2 where url = ?1').bind(url, istante(ora)).run();
}

// ───────── Carte ─────────

export async function carteDaAggiornare(db: D1Database, limite: number, primaDi: Date): Promise<CartaDaAggiornare[]> {
  const { results } = await db
    .prepare(
      `select id, piattaforma, chain, contratto, token_id from carte
       where metadati = '{}' or aggiornato < ?1
       order by aggiornato, id limit ?2`,
    )
    .bind(istante(primaDi), limite)
    .all<{ id: number; piattaforma: Piattaforma; chain: Chain; contratto: string; token_id: string }>();
  return results.map((r) => ({ id: r.id, piattaforma: r.piattaforma, chain: r.chain, contratto: r.contratto, tokenId: r.token_id }));
}

export interface AggiornamentoCarta {
  id: number;
  dati: DatiCarta;
  ora: string;
}

export async function aggiornaCarte(db: D1Database, carte: readonly AggiornamentoCarta[]): Promise<number> {
  if (carte.length === 0) return 0;
  const righe = carte.map((c) => ({
    id: c.id, n: c.dati.nome, g: c.dati.grader, v: c.dati.voto, ce: c.dati.certificato, vd: c.dati.valoreDichiaratoMicro,
    m: JSON.stringify(c.dati.metadati), o: istante(c.ora),
  }));
  const r = await db
    .prepare(
      `update carte as c set nome = n.value ->> 'n', grader = n.value ->> 'g', voto = n.value ->> 'v', certificato = n.value ->> 'ce',
         valore_dichiarato_micro = n.value ->> 'vd', metadati = n.value ->> 'm', aggiornato = n.value ->> 'o'
       from json_each(?1) as n
       where c.id = n.value ->> 'id'`,
    )
    .bind(JSON.stringify(righe))
    .run();
  return r.meta.changes;
}
