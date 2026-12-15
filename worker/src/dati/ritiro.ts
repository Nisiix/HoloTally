/**
 * Costo di ritiro in Italia (F4), parte Pro: carte salvate per il calcolatore (policy `carte_ritiro_proprie`:
 * tutto filtrato per utente) e confronto del costo tra piattaforme con le tariffe di `tariffe_ritiro`.
 * L'elenco e l'eliminazione valgono in ogni piano; salvare, modificare e confrontare solo nel Pro.
 */
import { confrontaRitiro, REGOLE_PIANO, type Piattaforma, type TariffaPiattaforma } from '@holotally/core';
import { ErroreDati, traduciErrore } from './errori.ts';
import { richiediPro } from './piano.ts';
import { leggiTariffe } from './pubblici.ts';
import type { ConfrontoRitiro, RigaCartaRitiro } from './tipi.ts';

export interface DatiCartaRitiro {
  /** Carta indicizzata, se l'utente la sceglie tra quelle note. */
  cartaId: number | null;
  /** Nome scritto dall'utente (1-80 caratteri); serve se manca `cartaId`. */
  etichetta: string | null;
  /** Valore della carta in euro, base di dazi e IVA all'importazione. */
  valoreEur: number;
}

const SELEZIONE = `select r.id, r.carta_id, r.etichetta, c.nome, r.valore_eur, r.creato, r.aggiornato
  from carte_ritiro r left join carte c on c.id = r.carta_id`;

function controllaDati(d: DatiCartaRitiro): void {
  if (d.cartaId === null && d.etichetta === null) throw new ErroreDati('input_non_valido');
}

export async function elencaCarteRitiro(db: D1Database, utenteId: string): Promise<RigaCartaRitiro[]> {
  const { results } = await db.prepare(`${SELEZIONE} where r.utente = ?1 order by r.creato, r.rowid`).bind(utenteId).all<RigaCartaRitiro>();
  return results;
}

/** Null se la carta salvata non esiste o non è dell'utente. */
export async function leggiCartaRitiro(db: D1Database, utenteId: string, id: string): Promise<RigaCartaRitiro | null> {
  return db.prepare(`${SELEZIONE} where r.utente = ?1 and r.id = ?2`).bind(utenteId, id).first<RigaCartaRitiro>();
}

/** Errori: limite_solo_pro, numero_massimo, input_non_valido (anche carta inesistente). */
export async function salvaCartaRitiro(db: D1Database, utenteId: string, d: DatiCartaRitiro, ora: Date = new Date()): Promise<RigaCartaRitiro> {
  controllaDati(d);
  await richiediPro(db, utenteId);
  let id: string | null;
  try {
    id = await db
      .prepare(
        `insert into carte_ritiro (utente, carta_id, etichetta, valore_eur, creato, aggiornato) values (?1, ?2, ?3, ?4, ?5, ?5)
         returning id`,
      )
      .bind(utenteId, d.cartaId, d.etichetta, d.valoreEur, ora.toISOString())
      .first<string>('id');
  } catch (e) {
    const tradotto = traduciErrore(e);
    throw tradotto instanceof ErroreDati && tradotto.codice === 'numero_massimo'
      ? new ErroreDati('numero_massimo', { massimo: REGOLE_PIANO.pro.maxCarteRitiro, causa: e })
      : tradotto;
  }
  const riga = id === null ? null : await leggiCartaRitiro(db, utenteId, id);
  if (!riga) throw new Error('Inserimento della carta salvata senza riga restituita');
  return riga;
}

/** Falso se la carta salvata non esiste o non è dell'utente. Errori: limite_solo_pro, input_non_valido. */
export async function aggiornaCartaRitiro(db: D1Database, utenteId: string, id: string, d: DatiCartaRitiro, ora: Date = new Date()): Promise<boolean> {
  controllaDati(d);
  await richiediPro(db, utenteId);
  try {
    const r = await db
      .prepare('update carte_ritiro set carta_id = ?3, etichetta = ?4, valore_eur = ?5, aggiornato = ?6 where utente = ?1 and id = ?2')
      .bind(utenteId, id, d.cartaId, d.etichetta, d.valoreEur, ora.toISOString())
      .run();
    return r.meta.changes > 0;
  } catch (e) {
    throw traduciErrore(e);
  }
}

export async function eliminaCartaRitiro(db: D1Database, utenteId: string, id: string): Promise<boolean> {
  const r = await db.prepare('delete from carte_ritiro where utente = ?1 and id = ?2').bind(utenteId, id).run();
  return r.meta.changes > 0;
}

/**
 * Costo finale di ritiro di una carta del valore indicato su ogni piattaforma, con la tariffa più recente
 * del paese (Pro). Le piattaforme senza tariffa risultano `tariffa_non_disponibile`.
 */
export async function confrontoRitiro(db: D1Database, utenteId: string, valoreEur: number, paese = 'IT'): Promise<ConfrontoRitiro> {
  await richiediPro(db, utenteId);
  const tariffe: Partial<Record<Piattaforma, TariffaPiattaforma>> = {};
  for (const t of await leggiTariffe(db, paese)) {
    tariffe[t.piattaforma] = {
      spedizioneEur: t.spedizione_eur,
      commissioniEur: t.commissioni_eur,
      sdoganamentoEur: t.sdoganamento_eur,
      dazioQuota: t.dazio_quota,
      ivaQuota: t.iva_quota,
      origineUe: t.origine_ue,
      validoDal: t.valido_dal,
      fonte: t.fonte,
    };
  }
  return { valoreEur, paese, voci: confrontaRitiro(valoreEur, tariffe) };
}

/** Confronto per una carta salvata dell'utente; null se non è sua. */
export async function confrontoCartaRitiro(db: D1Database, utenteId: string, id: string, paese = 'IT'): Promise<ConfrontoRitiro | null> {
  await richiediPro(db, utenteId);
  const carta = await leggiCartaRitiro(db, utenteId, id);
  return carta ? confrontoRitiro(db, utenteId, carta.valore_eur, paese) : null;
}
