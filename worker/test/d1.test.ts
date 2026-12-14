import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { comeD1, D1Doppio, fileMigrazioni } from './d1.ts';

let doppio: D1Doppio;
let db: D1Database;

beforeEach(async () => {
  doppio = new D1Doppio();
  db = comeD1(doppio);
  await db.exec('create table t (id integer primary key, testo text not null unique, flag integer);');
});
afterEach(() => doppio.close());

describe('doppio di prova di D1', () => {
  it('restituisce risultati e meta nella forma di D1', async () => {
    const scritto = await db.prepare('insert into t (testo, flag) values (?1, ?2)').bind('uno', true).run();
    expect(scritto.success).toBe(true);
    expect(scritto.results).toEqual([]);
    expect(scritto.meta.changes).toBe(1);
    expect(scritto.meta.last_row_id).toBe(1);
    const letto = await db.prepare('select testo, flag from t').all();
    expect(letto.results).toEqual([{ testo: 'uno', flag: 1 }]);
    expect(letto.meta.changes).toBe(0);
  });

  it('first restituisce la prima riga, una colonna o null', async () => {
    await db.prepare('insert into t (testo) values (?1), (?2)').bind('a', 'b').run();
    expect(await db.prepare('select testo from t order by id').first()).toEqual({ testo: 'a' });
    expect(await db.prepare('select testo from t order by id desc').first('testo')).toBe('b');
    expect(await db.prepare('select testo from t where id = 99').first()).toBeNull();
  });

  it('raw restituisce array, con i nomi delle colonne se richiesti', async () => {
    await db.prepare('insert into t (testo) values (?1)').bind('a').run();
    expect(await db.prepare('select id, testo from t').raw()).toEqual([[1, 'a']]);
    expect(await db.prepare('select id, testo from t').raw({ columnNames: true })).toEqual([['id', 'testo'], [1, 'a']]);
  });

  it('returning restituisce le righe scritte', async () => {
    const r = await db.prepare('insert into t (testo) values (?1) returning id, testo').bind('x').all();
    expect(r.results).toEqual([{ id: 1, testo: 'x' }]);
    expect(r.meta.changes).toBe(1);
  });

  it('batch è atomico: se un\'istruzione fallisce non resta nulla', async () => {
    await expect(
      db.batch([
        db.prepare('insert into t (testo) values (?1)').bind('a'),
        db.prepare('insert into t (testo) values (?1)').bind('a'),
      ]),
    ).rejects.toThrow(/D1_ERROR: UNIQUE constraint failed/);
    expect(await db.prepare('select count(*) as n from t').first('n')).toBe(0);
    const ok = await db.batch([db.prepare('insert into t (testo) values (?1)').bind('a'), db.prepare('select count(*) as n from t')]);
    expect(ok[1]!.results).toEqual([{ n: 1 }]);
  });

  it('rifiuta undefined come D1', () => {
    expect(() => db.prepare('select ?1').bind(undefined)).toThrow(/D1_TYPE_ERROR/);
  });

  it('applica le chiavi esterne', async () => {
    await db.exec('create table figlio (padre integer not null references t (id));');
    await expect(db.prepare('insert into figlio (padre) values (42)').run()).rejects.toThrow(/FOREIGN KEY constraint failed/);
  });
});

describe('migrazioni', () => {
  it('hanno il formato di Wrangler (NNNN_nome.sql) e numeri consecutivi', () => {
    const file = fileMigrazioni();
    expect(file.length).toBeGreaterThan(0);
    file.forEach((f, i) => expect(f.startsWith(String(i + 1).padStart(4, '0') + '_')).toBe(true));
  });
});
