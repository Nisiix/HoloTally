/**
 * Doppio di prova di D1 su `node:sqlite` (DatabaseSync, in memoria): stessa interfaccia di
 * D1Database (prepare/bind/first/all/run/raw, batch atomico, exec) e stesse forme dei risultati,
 * così il livello dati gira nei test senza Wrangler. Le migrazioni sono quelle reali di worker/migrations.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

const CARTELLA_MIGRAZIONI = join(import.meta.dirname, '..', 'migrations');

/** `node:sqlite` è sperimentale in Node 22: si carica una volta sola senza stampare l'avviso. */
function caricaSqlite(): typeof import('node:sqlite') {
  const originale = process.emitWarning;
  process.emitWarning = ((avviso: string | Error, ...resto: unknown[]) => {
    const testo = typeof avviso === 'string' ? avviso : avviso.message;
    const tipo = typeof resto[0] === 'string' ? resto[0] : (resto[0] as { type?: string } | undefined)?.type;
    if ((tipo === 'ExperimentalWarning' || (avviso as Error).name === 'ExperimentalWarning') && /SQLite/i.test(testo)) return;
    (originale as (...a: unknown[]) => void).call(process, avviso, ...resto);
  }) as typeof process.emitWarning;
  try {
    return process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  } finally {
    process.emitWarning = originale;
  }
}

const sqlite = caricaSqlite();

/** Come D1: i booleani diventano 0/1, undefined è un errore. */
function valoreD1(v: unknown): SQLInputValue {
  if (v === undefined) throw new TypeError("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'bigint') return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  throw new TypeError(`D1_TYPE_ERROR: Type '${typeof v}' not supported`);
}

/** Errore nel formato di D1 ("D1_ERROR: <messaggio di SQLite>"), con l'originale come causa. */
function erroreD1(e: unknown): Error {
  const messaggio = e instanceof Error ? e.message : String(e);
  return new Error(`D1_ERROR: ${messaggio}`, { cause: e });
}

function meta(changes: number, lastRowId: number, inizio: number): D1Meta & Record<string, unknown> {
  return {
    duration: performance.now() - inizio,
    size_after: 0,
    rows_read: 0,
    rows_written: changes,
    last_row_id: lastRowId,
    changed_db: changes > 0,
    changes,
  };
}

class StatementDoppio {
  readonly #db: DatabaseSync;
  readonly #sql: string;
  readonly #valori: SQLInputValue[];

  constructor(db: DatabaseSync, sql: string, valori: SQLInputValue[] = []) {
    this.#db = db;
    this.#sql = sql;
    this.#valori = valori;
  }

  bind(...valori: unknown[]): StatementDoppio {
    return new StatementDoppio(this.#db, this.#sql, valori.map(valoreD1));
  }

  /** Esegue in modo sincrono: lo usano sia le singole istruzioni sia `batch`. */
  eseguiSubito<T>(): D1Result<T> {
    const inizio = performance.now();
    try {
      const prima = this.#totaleModifiche();
      const istruzione = this.#db.prepare(this.#sql);
      let righe: T[] = [];
      if (istruzione.columns().length > 0) {
        righe = istruzione.all(...this.#valori).map((r) => ({ ...r }) as T);
      } else {
        istruzione.run(...this.#valori);
      }
      // Le modifiche contano solo se questa istruzione ha scritto (una SELECT non azzera changes()).
      const stato = this.#db.prepare('select changes() as c, last_insert_rowid() as r').get() as { c: number; r: number };
      const modifiche = this.#totaleModifiche() === prima ? 0 : stato.c;
      return { success: true, results: righe, meta: meta(modifiche, stato.r, inizio) };
    } catch (e) {
      throw erroreD1(e);
    }
  }

  #totaleModifiche(): number {
    return (this.#db.prepare('select total_changes() as t').get() as { t: number }).t;
  }

  async first<T = Record<string, unknown>>(colonna?: string): Promise<T | null> {
    const riga = this.eseguiSubito<Record<string, unknown>>().results[0];
    if (!riga) return null;
    if (colonna === undefined) return riga as T;
    if (!(colonna in riga)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${colonna})`);
    return riga[colonna] as T;
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.eseguiSubito<T>();
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.eseguiSubito<T>();
  }

  async raw<T = unknown[]>(opzioni?: { columnNames?: boolean }): Promise<T[]> {
    try {
      const istruzione = this.#db.prepare(this.#sql);
      const nomi = istruzione.columns().map((c) => c.name);
      istruzione.setReturnArrays(true);
      const righe = nomi.length > 0 ? (istruzione.all(...this.#valori) as unknown as T[]) : (istruzione.run(...this.#valori), []);
      return opzioni?.columnNames ? ([nomi, ...righe] as unknown as T[]) : righe;
    } catch (e) {
      throw erroreD1(e);
    }
  }
}

export class D1Doppio {
  readonly sqlite: DatabaseSync;

  constructor() {
    this.sqlite = new sqlite.DatabaseSync(':memory:');
    this.sqlite.exec('pragma foreign_keys = on');
  }

  prepare(sql: string): StatementDoppio {
    return new StatementDoppio(this.sqlite, sql);
  }

  /** Come D1: tutte le istruzioni in una transazione; se una fallisce non resta nulla. */
  async batch<T = unknown>(istruzioni: StatementDoppio[]): Promise<D1Result<T>[]> {
    this.sqlite.exec('begin');
    try {
      const risultati = istruzioni.map((i) => i.eseguiSubito<T>());
      this.sqlite.exec('commit');
      return risultati;
    } catch (e) {
      this.sqlite.exec('rollback');
      throw e;
    }
  }

  async exec(sql: string): Promise<D1ExecResult> {
    const inizio = performance.now();
    try {
      this.sqlite.exec(sql);
    } catch (e) {
      throw erroreD1(e);
    }
    const count = sql.split(';').filter((parte) => parte.trim() !== '').length;
    return { count, duration: performance.now() - inizio };
  }

  withSession(): D1DatabaseSession {
    return {
      prepare: (sql: string) => this.prepare(sql),
      batch: (istruzioni: D1PreparedStatement[]) => this.batch(istruzioni as unknown as StatementDoppio[]),
      getBookmark: () => null,
    } as unknown as D1DatabaseSession;
  }

  async dump(): Promise<ArrayBuffer> {
    throw new Error('dump() non è supportato dal doppio di prova');
  }

  close(): void {
    this.sqlite.close();
  }
}

/** Il doppio con il tipo di D1, da passare al livello dati. */
export function comeD1(db: D1Doppio): D1Database {
  return db as unknown as D1Database;
}

export function fileMigrazioni(): string[] {
  return readdirSync(CARTELLA_MIGRAZIONI).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
}

/** Database nuovo in memoria con tutte le migrazioni applicate in ordine. */
export function creaDatabase(): { doppio: D1Doppio; db: D1Database } {
  const doppio = new D1Doppio();
  for (const f of fileMigrazioni()) doppio.sqlite.exec(readFileSync(join(CARTELLA_MIGRAZIONI, f), 'utf8'));
  return { doppio, db: comeD1(doppio) };
}

/** Utente di Better Auth (tabella "user") con un id testuale. */
export async function creaUtente(db: D1Database, id: string): Promise<void> {
  await db.prepare('insert into "user" (id, name, email) values (?1, ?2, ?3)').bind(id, id, `${id}@esempio.it`).run();
}

export async function attivaPro(db: D1Database, attivo: boolean): Promise<void> {
  await db.prepare(`update impostazioni set valore = ?1 where chiave = 'pro_attivo'`).bind(JSON.stringify(attivo)).run();
}

/** Abbonamento Stripe attivo e senza scadenza: con il Pro attivo l'utente è Pro. */
export async function rendiPro(db: D1Database, utente: string): Promise<void> {
  await db.prepare(`insert into abbonamenti (utente, stato) values (?1, 'active') on conflict (utente) do update set stato = 'active'`)
    .bind(utente).run();
}
