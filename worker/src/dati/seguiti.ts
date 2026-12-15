/**
 * Carte e pack seguiti (policy `carte_seguite_proprie` e `pack_seguiti_propri`): l'utente vede e
 * toglie i propri in ogni piano (anche dopo essere tornato al Free), ma ne aggiunge di nuovi e cambia
 * la soglia degli avvisi solo nel Pro (errore `limite_solo_pro`). I numeri massimi li applicano i
 * trigger di 0004_seguiti_e_ritiro.sql (errore `numero_massimo`).
 */
import {
  differenzaPrezzi,
  prezzoDiRiferimento,
  REGOLE_PIANO,
  SOGLIA_DIFFERENZA_PCT,
  type DifferenzaPrezzi,
  type Piattaforma,
  type PrezzoPiattaforma,
  type TipoMovimento,
} from '@holotally/core';
import { ErroreDati, traduciErrore } from './errori.ts';
import { richiediPro } from './piano.ts';
import type { RigaCartaSeguita, RigaPackSeguitoDettaglio } from './tipi.ts';

/** Tipi di passaggio il cui prezzo è una vendita sul mercato (non pack né rivendita alla piattaforma). */
export const TIPI_VENDITA_SQL = `('vendita', 'acquisto_mercato')`;

function conMassimo(e: unknown, massimo: number): unknown {
  const tradotto = traduciErrore(e);
  return tradotto instanceof ErroreDati && tradotto.codice === 'numero_massimo' ? new ErroreDati('numero_massimo', { massimo, causa: e }) : tradotto;
}

// ───────── Prezzi tra piattaforme (F6) ─────────

interface RigaPrezzoGruppo {
  seguita: number;
  id: number;
  piattaforma: Piattaforma;
  valore_dichiarato_micro: number | null;
  aggiornato: string;
  ultima_vendita_micro: number | null;
  ultima_vendita_il: string | null;
  vendita_micro: number | null;
  vendita_il: string | null;
}

/**
 * Per ogni carta indicata, la differenza di prezzo tra piattaforme della stessa carta graduata
 * (stesso grader e certificato). Una sola query; le carte senza certificato hanno differenza null.
 */
export async function differenzeDiPrezzo(db: D1Database, cartaIds: readonly number[], ora: Date): Promise<Map<number, DifferenzaPrezzi | null>> {
  const esito = new Map<number, DifferenzaPrezzi | null>(cartaIds.map((id) => [id, null]));
  if (cartaIds.length === 0) return esito;
  const { results } = await db
    .prepare(
      `with sel as (select distinct cast(value as integer) as carta_id from json_each(?1)),
       base as (
         select s.carta_id as seguita, c.grader, c.certificato from sel s join carte c on c.id = s.carta_id
         where c.grader is not null and c.certificato is not null
       )
       select b.seguita, g.id, g.piattaforma, g.valore_dichiarato_micro, g.aggiornato, g.ultima_vendita_micro, g.ultima_vendita_il,
              v.prezzo_micro as vendita_micro, v.data as vendita_il
       from base b
       join carte g on g.grader = b.grader and g.certificato = b.certificato
       left join passaggi_carta v on v.id = (
         select p.id from passaggi_carta p
         where p.carta_id = g.id and p.prezzo_micro is not null and p.tipo in ${TIPI_VENDITA_SQL}
         order by p.data desc, p.indice_evento desc, p.id desc limit 1
       )
       order by b.seguita, g.id`,
    )
    .bind(JSON.stringify([...new Set(cartaIds)]))
    .all<RigaPrezzoGruppo>();
  const gruppi = new Map<number, PrezzoPiattaforma[]>();
  for (const r of results) {
    const vendita = ultimaVendita(r.vendita_micro, r.vendita_il, r.ultima_vendita_micro, r.ultima_vendita_il);
    const prezzo = prezzoDiRiferimento(
      { venditaMicro: vendita?.micro ?? null, venditaIl: vendita?.il ?? null, valoreDichiaratoMicro: r.valore_dichiarato_micro, aggiornato: r.aggiornato },
      ora,
    );
    if (!prezzo) continue;
    const gruppo = gruppi.get(r.seguita) ?? [];
    gruppo.push({ ...prezzo, piattaforma: r.piattaforma, cartaId: r.id });
    gruppi.set(r.seguita, gruppo);
  }
  for (const [id, prezzi] of gruppi) esito.set(id, differenzaPrezzi(prezzi));
  return esito;
}

/** La più recente tra la vendita dai passaggi (`daPassaggio`) e quella salvata sulla carta. */
function ultimaVendita(
  aMicro: number | null,
  aIl: string | null,
  bMicro: number | null,
  bIl: string | null,
): { micro: number; il: string; daPassaggio: boolean } | null {
  const a = aMicro !== null && aIl !== null ? { micro: aMicro, il: aIl, daPassaggio: true } : null;
  const b = bMicro !== null && bIl !== null ? { micro: bMicro, il: bIl, daPassaggio: false } : null;
  if (a && b) return b.il > a.il ? b : a;
  return a ?? b;
}

// ───────── Carte seguite ─────────

export async function elencaCarteSeguite(db: D1Database, utenteId: string): Promise<number[]> {
  const { results } = await db
    .prepare('select carta_id from carte_seguite where utente = ?1 order by creato, rowid')
    .bind(utenteId)
    .all<{ carta_id: number }>();
  return results.map((r) => r.carta_id);
}

interface RigaSeguitaSql {
  carta_id: number;
  creato: string;
  soglia_differenza_pct: number | null;
  id: number;
  piattaforma: Piattaforma;
  chain: RigaCartaSeguita['carta']['chain'];
  nome: string | null;
  grader: string | null;
  voto: string | null;
  certificato: string | null;
  proprietario: string | null;
  valore_dichiarato_micro: number | null;
  aggiornato: string;
  ultima_vendita_micro: number | null;
  ultima_vendita_il: string | null;
  v_prezzo: number | null;
  v_data: string | null;
  v_piattaforma: Piattaforma | null;
  v_tipo: TipoMovimento | null;
}

/**
 * Carte seguite dall'utente con proprietario attuale, ultima vendita e differenza di prezzo tra
 * piattaforme; con `cartaId` solo quella (elenco vuoto se l'utente non la segue).
 */
export async function elencaCarteSeguiteDettaglio(
  db: D1Database,
  utenteId: string,
  ora: Date = new Date(),
  cartaId: number | null = null,
): Promise<RigaCartaSeguita[]> {
  const { results } = await db
    .prepare(
      `select cs.carta_id, cs.creato, cs.soglia_differenza_pct,
              c.id, c.piattaforma, c.chain, c.nome, c.grader, c.voto, c.certificato, c.proprietario, c.valore_dichiarato_micro,
              c.aggiornato, c.ultima_vendita_micro, c.ultima_vendita_il,
              v.prezzo_micro as v_prezzo, v.data as v_data, v.piattaforma as v_piattaforma, v.tipo as v_tipo
       from carte_seguite cs
       join carte c on c.id = cs.carta_id
       left join passaggi_carta v on v.id = (
         select p.id from passaggi_carta p
         where p.carta_id = c.id and p.prezzo_micro is not null and p.tipo in ${TIPI_VENDITA_SQL}
         order by p.data desc, p.indice_evento desc, p.id desc limit 1
       )
       where cs.utente = ?1 and (?2 is null or cs.carta_id = ?2)
       order by cs.creato, cs.rowid`,
    )
    .bind(utenteId, cartaId)
    .all<RigaSeguitaSql>();
  const differenze = await differenzeDiPrezzo(db, results.map((r) => r.carta_id), ora);
  return results.map((r): RigaCartaSeguita => {
    const vendita = ultimaVendita(r.v_prezzo, r.v_data, r.ultima_vendita_micro, r.ultima_vendita_il);
    return {
      carta_id: r.carta_id,
      creato: r.creato,
      soglia_differenza_pct: r.soglia_differenza_pct,
      carta: {
        id: r.id,
        piattaforma: r.piattaforma,
        chain: r.chain,
        nome: r.nome,
        grader: r.grader,
        voto: r.voto,
        certificato: r.certificato,
        proprietario: r.proprietario,
        valore_dichiarato_micro: r.valore_dichiarato_micro,
        aggiornato: r.aggiornato,
      },
      ultima_vendita: vendita
        ? {
            prezzo_micro: vendita.micro,
            data: vendita.il,
            piattaforma: vendita.daPassaggio ? r.v_piattaforma : r.piattaforma,
            tipo: vendita.daPassaggio ? r.v_tipo : null,
          }
        : null,
      differenza: differenze.get(r.carta_id) ?? null,
    };
  });
}

/**
 * Segue una carta (Pro). Già seguita: nessun cambiamento. Si avvisano solo i passaggi successivi
 * a quelli già registrati. Errori: limite_solo_pro, numero_massimo, input_non_valido (carta inesistente
 * o soglia fuori dai limiti).
 */
export async function seguiCarta(
  db: D1Database,
  utenteId: string,
  cartaId: number,
  sogliaDifferenzaPct: number | null = SOGLIA_DIFFERENZA_PCT.predefinita,
): Promise<void> {
  await richiediPro(db, utenteId);
  try {
    await db
      .prepare(
        `insert into carte_seguite (utente, carta_id, soglia_differenza_pct, ultimo_passaggio_visto)
         values (?1, ?2, ?3, (select coalesce(max(p.id), 0) from passaggi_carta p where p.carta_id = ?2))
         on conflict do nothing`,
      )
      .bind(utenteId, cartaId, sogliaDifferenzaPct)
      .run();
  } catch (e) {
    throw conMassimo(e, REGOLE_PIANO.pro.maxCarteSeguite);
  }
}

/** Cambia la soglia dell'avviso sulla differenza di prezzo (Pro). Falso se l'utente non segue la carta. */
export async function impostaSogliaCarta(db: D1Database, utenteId: string, cartaId: number, sogliaDifferenzaPct: number | null): Promise<boolean> {
  await richiediPro(db, utenteId);
  try {
    const r = await db
      .prepare('update carte_seguite set soglia_differenza_pct = ?3 where utente = ?1 and carta_id = ?2')
      .bind(utenteId, cartaId, sogliaDifferenzaPct)
      .run();
    return r.meta.changes > 0;
  } catch (e) {
    throw traduciErrore(e);
  }
}

export async function smettiDiSeguireCarta(db: D1Database, utenteId: string, cartaId: number): Promise<boolean> {
  const r = await db.prepare('delete from carte_seguite where utente = ?1 and carta_id = ?2').bind(utenteId, cartaId).run();
  return r.meta.changes > 0;
}

// ───────── Pack seguiti ─────────

/** Pack seguiti con nome e data della versione attuale delle regole; con `pack` solo quello. */
export async function elencaPackSeguiti(
  db: D1Database,
  utenteId: string,
  pack: { piattaforma: Piattaforma; packSlug: string } | null = null,
): Promise<RigaPackSeguitoDettaglio[]> {
  const { results } = await db
    .prepare(
      `select ps.piattaforma, ps.pack_slug, ps.creato, r.nome, r.letto_il as ultima_modifica
       from pack_seguiti ps
       left join regole_pack r on r.id = (
         select x.id from regole_pack x where x.piattaforma = ps.piattaforma and x.pack_slug = ps.pack_slug
         order by x.letto_il desc, x.id desc limit 1
       )
       where ps.utente = ?1 and (?2 is null or (ps.piattaforma = ?2 and ps.pack_slug = ?3))
       order by ps.creato, ps.rowid`,
    )
    .bind(utenteId, pack?.piattaforma ?? null, pack?.packSlug ?? null)
    .all<RigaPackSeguitoDettaglio>();
  return results;
}

/**
 * Segue un pack (Pro), identificato come in `regole_pack` o `sorgenti_regole`. La versione attuale delle
 * regole vale come già vista. Errori: limite_solo_pro, non_trovato (pack sconosciuto), numero_massimo.
 */
export async function seguiPack(db: D1Database, utenteId: string, piattaforma: Piattaforma, packSlug: string): Promise<void> {
  await richiediPro(db, utenteId);
  let inseriti: number;
  try {
    const r = await db
      .prepare(
        `insert into pack_seguiti (utente, piattaforma, pack_slug, ultima_versione_vista)
         select ?1, ?2, ?3, (
           select x.id from regole_pack x where x.piattaforma = ?2 and x.pack_slug = ?3 order by x.letto_il desc, x.id desc limit 1
         )
         where exists (select 1 from regole_pack x where x.piattaforma = ?2 and x.pack_slug = ?3)
            or exists (select 1 from sorgenti_regole s where s.piattaforma = ?2 and s.pack_slug = ?3)
         on conflict do nothing`,
      )
      .bind(utenteId, piattaforma, packSlug)
      .run();
    inseriti = r.meta.changes;
  } catch (e) {
    throw conMassimo(e, REGOLE_PIANO.pro.maxPackSeguiti);
  }
  if (inseriti === 0 && (await elencaPackSeguiti(db, utenteId, { piattaforma, packSlug })).length === 0) throw new ErroreDati('non_trovato');
}

export async function smettiDiSeguirePack(db: D1Database, utenteId: string, piattaforma: Piattaforma, packSlug: string): Promise<boolean> {
  const r = await db
    .prepare('delete from pack_seguiti where utente = ?1 and piattaforma = ?2 and pack_slug = ?3')
    .bind(utenteId, piattaforma, packSlug)
    .run();
  return r.meta.changes > 0;
}
