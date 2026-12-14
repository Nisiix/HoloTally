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
  c: { chain?: string; contratto?: string; tokenId: string; nome?: string | null; proprietario?: string | null; certificato?: string | null },
): Promise<number> {
  const id = await db
    .prepare(
      `insert into carte (piattaforma, chain, contratto, token_id, nome, proprietario, grader, certificato)
       values ('courtyard', ?1, ?2, ?3, ?4, ?5, case when ?6 is null then null else 'PSA' end, ?6) returning id`,
    )
    .bind(c.chain ?? 'polygon', c.contratto ?? '0xc', c.tokenId, c.nome ?? null, c.proprietario ?? null, c.certificato ?? null)
    .first<number>('id');
  return id!;
}

/** Conteggio delle righe di una tabella (nome fisso scritto nel test, mai da input). */
export async function conta(db: D1Database, tabella: string, dove = '1 = 1', ...valori: unknown[]): Promise<number> {
  return (await db.prepare(`select count(*) as n from ${tabella} where ${dove}`).bind(...valori).first<number>('n'))!;
}
