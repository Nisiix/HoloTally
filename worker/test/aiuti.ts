/** Utenti, indirizzi e righe di prova condivisi dai test del worker. */
import { creaDatabase, creaUtente, type D1Doppio } from './d1.ts';

export const A = 'utente-a';
export const B = 'utente-b';
export const SOL_1 = 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3';
export const SOL_2 = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const EVM_1 = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';

/** Indirizzo EVM valido e diverso per ogni `n`. */
export function evm(n: number): string {
  return `0x${n.toString(16).padStart(40, '0')}`;
}

/** Database nuovo con gli utenti A e B. */
export async function databaseConUtenti(): Promise<{ doppio: D1Doppio; db: D1Database }> {
  const creato = creaDatabase();
  await creaUtente(creato.db, A);
  await creaUtente(creato.db, B);
  return creato;
}

export const ADESSO = () => new Date().toISOString();

export interface MovimentoDiProva {
  wallet: string;
  data?: string;
  tx?: string;
  indice?: number;
  tipo?: string;
  importo?: number;
  chain?: string;
  cartaId?: number | null;
}

export async function inserisciMovimento(db: D1Database, m: MovimentoDiProva): Promise<void> {
  await db
    .prepare(
      `insert into movimenti (chain, tx, indice_evento, data, wallet, piattaforma, tipo, importo_micro, token, carta_id)
       values (?1, ?2, ?3, ?4, ?5, 'collector_crypt', ?6, ?7, 'USDC', ?8)`,
    )
    .bind(m.chain ?? 'solana', m.tx ?? 'tx1', m.indice ?? 0, m.data ?? ADESSO(), m.wallet, m.tipo ?? 'acquisto_pack', m.importo ?? 1_000_000,
      m.cartaId ?? null)
    .run();
}

export async function inserisciCarta(
  db: D1Database,
  c: {
    chain?: string; contratto?: string; tokenId: string; nome?: string | null; proprietario?: string | null; certificato?: string | null;
    piattaforma?: string; valoreDichiaratoMicro?: number | null; aggiornato?: string;
  },
): Promise<number> {
  const id = await db
    .prepare(
      `insert into carte (piattaforma, chain, contratto, token_id, nome, proprietario, grader, certificato, valore_dichiarato_micro, aggiornato)
       values (?7, ?1, ?2, ?3, ?4, ?5, case when ?6 is null then null else 'PSA' end, ?6, ?8, ?9) returning id`,
    )
    .bind(c.chain ?? 'polygon', c.contratto ?? '0xc', c.tokenId, c.nome ?? null, c.proprietario ?? null, c.certificato ?? null,
      c.piattaforma ?? 'courtyard', c.valoreDichiaratoMicro ?? null, c.aggiornato ?? ADESSO())
    .first<number>('id');
  return id!;
}

/** Passaggio di mano di una carta (come lo scrive l'indicizzatore); restituisce l'id. */
export async function inserisciPassaggio(
  db: D1Database,
  p: { cartaId: number; tx: string; data?: string; tipo?: string; prezzoMicro?: number | null; piattaforma?: string; a?: string | null },
): Promise<number> {
  const id = await db
    .prepare(
      `insert into passaggi_carta (carta_id, chain, tx, indice_evento, data, da, a, tipo, piattaforma, prezzo_micro)
       values (?1, 'polygon', ?2, 0, ?3, null, ?4, ?5, ?6, ?7) returning id`,
    )
    .bind(p.cartaId, p.tx, p.data ?? ADESSO(), p.a ?? null, p.tipo ?? 'trasferimento_in', p.piattaforma ?? 'courtyard', p.prezzoMicro ?? null)
    .first<number>('id');
  return id!;
}

/** Versione delle regole di un pack; restituisce l'id. */
export async function inserisciRegola(
  db: D1Database,
  r: { packSlug: string; hash: string; lettoIl: string; piattaforma?: string; nome?: string; prezzoMicro?: number | null;
    quotaBuyback?: number | null; finestraBuyback?: string | null; distribuzione?: unknown },
): Promise<number> {
  const id = await db
    .prepare(
      `insert into regole_pack (piattaforma, pack_slug, nome, url_fonte, letto_il, prezzo_micro, quota_buyback, finestra_buyback, distribuzione, hash)
       values (?1, ?2, ?3, 'https://esempio/regole', ?4, ?5, ?6, ?7, ?8, ?9) returning id`,
    )
    .bind(r.piattaforma ?? 'courtyard', r.packSlug, r.nome ?? 'Pack di prova', r.lettoIl, r.prezzoMicro ?? null, r.quotaBuyback ?? null,
      r.finestraBuyback ?? null, r.distribuzione === undefined ? null : JSON.stringify(r.distribuzione), r.hash)
    .first<number>('id');
  return id!;
}

/** Conteggio delle righe di una tabella (nome fisso scritto nel test, mai da input). */
export async function conta(db: D1Database, tabella: string, dove = '1 = 1', ...valori: unknown[]): Promise<number> {
  return (await db.prepare(`select count(*) as n from ${tabella} where ${dove}`).bind(...valori).first<number>('n'))!;
}
