/**
 * Database di prova in memoria (PGlite) con le migrazioni reali e un'imitazione minima
 * di ciò che Supabase fornisce: schema auth, auth.uid() e ruoli anon, authenticated, service_role.
 */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CARTELLA_MIGRAZIONI = join(import.meta.dirname, '..', 'migrations');

const IMITAZIONE_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function creaDatabase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(IMITAZIONE_SUPABASE);
  const file = readdirSync(CARTELLA_MIGRAZIONI).filter((f) => f.endsWith('.sql')).sort();
  for (const f of file) await db.exec(readFileSync(join(CARTELLA_MIGRAZIONI, f), 'utf8'));
  return db;
}

export async function creaUtente(db: PGlite, id: string): Promise<void> {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id.slice(0, 4)}@esempio.it`]);
}

/** Esegue una funzione come un ruolo (e un utente), poi torna al superutente. */
export async function come<T>(
  db: PGlite,
  ruolo: 'anon' | 'authenticated' | 'service_role',
  utente: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await db.exec(`set role ${ruolo}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [utente ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

export async function attivaPro(db: PGlite, attivo: boolean): Promise<void> {
  await db.query(`update public.impostazioni set valore = $1::jsonb where chiave = 'pro_attivo'`, [JSON.stringify(attivo)]);
}
