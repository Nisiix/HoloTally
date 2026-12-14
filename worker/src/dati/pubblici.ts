/**
 * Dati pubblici in sola lettura (policy `lettura_pubblica` della RLS): cambi, carte, passaggi,
 * regole dei pack, tariffe di ritiro e registro degli indirizzi. Nessun utente richiesto.
 */
import type { Piattaforma } from '@holotally/core';
import { conBooleani, conJson, giorno } from './comune.ts';
import type { RigaCambio, RigaCarta, RigaIndirizzo, RigaPassaggio, RigaRegola, RigaTariffa } from './tipi.ts';

// ── Cambi ──

/**
 * Cambi EUR/USD in ordine di giorno: dal giorno indicato (o tutti) più l'ultimo giorno precedente,
 * che copre l'inizio del periodo quando cade in un fine settimana o in un festivo senza quotazione.
 */
export async function leggiCambi(db: D1Database, dal?: string | Date | null): Promise<RigaCambio[]> {
  if (dal === undefined || dal === null) {
    const { results } = await db.prepare('select giorno, eur_per_usd from cambi_eur order by giorno').all<RigaCambio>();
    return results;
  }
  const inizio = giorno(dal);
  const [prima, dopo] = await db.batch<RigaCambio>([
    db.prepare('select giorno, eur_per_usd from cambi_eur where giorno < ?1 order by giorno desc limit 1').bind(inizio),
    db.prepare('select giorno, eur_per_usd from cambi_eur where giorno >= ?1 order by giorno').bind(inizio),
  ]);
  return [...(prima?.results ?? []), ...(dopo?.results ?? [])];
}

// ── Carte ──

function aCarta(r: Record<string, unknown>): RigaCarta {
  return conJson<RigaCarta>(r, ['metadati']);
}

export async function leggiCarta(db: D1Database, id: number): Promise<RigaCarta | null> {
  const riga = await db.prepare('select * from carte where id = ?1').bind(id).first();
  return riga ? aCarta(riga) : null;
}

/** Passaggi di mano di una carta, dal più recente. */
export async function passaggiCarta(db: D1Database, cartaId: number): Promise<RigaPassaggio[]> {
  const { results } = await db
    .prepare('select * from passaggi_carta where carta_id = ?1 order by data desc, indice_evento desc, id desc')
    .bind(cartaId)
    .all<RigaPassaggio>();
  return results;
}

/** Stessa carta gradata su più piattaforme, collegata dal numero di certificato. */
export async function carteConCertificato(db: D1Database, certificato: string): Promise<RigaCarta[]> {
  const { results } = await db.prepare('select * from carte where certificato = ?1 order by piattaforma, id').bind(certificato).all();
  return results.map(aCarta);
}

// ── Regole dei pack ──

export interface Pagina {
  limite: number;
  offset: number;
}

function aRegola(r: Record<string, unknown>): RigaRegola {
  return conJson<RigaRegola>(r, ['distribuzione']);
}

/** Versioni delle regole dalla più recente; con `pagina` una pagina sola, altrimenti tutte. */
export async function leggiRegole(db: D1Database, pagina?: Pagina): Promise<RigaRegola[]> {
  const sql = 'select * from regole_pack order by letto_il desc, id desc';
  const istruzione = pagina
    ? db.prepare(`${sql} limit ?1 offset ?2`).bind(Math.max(0, Math.trunc(pagina.limite)), Math.max(0, Math.trunc(pagina.offset)))
    : db.prepare(sql);
  const { results } = await istruzione.all();
  return results.map(aRegola);
}

export async function regolaAttuale(db: D1Database, piattaforma: Piattaforma, packSlug: string): Promise<RigaRegola | null> {
  const riga = await db
    .prepare('select * from regole_pack where piattaforma = ?1 and pack_slug = ?2 order by letto_il desc, id desc limit 1')
    .bind(piattaforma, packSlug)
    .first();
  return riga ? aRegola(riga) : null;
}

// ── Tariffe di ritiro ──

/** Una tariffa per piattaforma: la più recente per il paese indicato. */
export async function leggiTariffe(db: D1Database, paese = 'IT'): Promise<RigaTariffa[]> {
  const { results } = await db
    .prepare(
      `select * from (
         select t.*, row_number() over (partition by t.piattaforma order by t.valido_dal desc, t.id desc) as ordine
         from tariffe_ritiro t where t.paese = ?1
       ) where ordine = 1
       order by valido_dal desc, piattaforma`,
    )
    .bind(paese)
    .all();
  return results.map((r) => {
    const { ordine: _ordine, ...riga } = r;
    return conBooleani<RigaTariffa>(riga, ['origine_ue']);
  });
}

// ── Registro degli indirizzi ──

export async function leggiIndirizzi(db: D1Database): Promise<RigaIndirizzo[]> {
  const { results } = await db.prepare('select * from indirizzi_piattaforma order by id').all();
  return results.map((r) => conBooleani<RigaIndirizzo>(r, ['verificato']));
}
