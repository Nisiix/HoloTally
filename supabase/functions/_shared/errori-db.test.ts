import { describe, expect, it } from 'vitest';
import { erroreDaDb } from './errori-db.ts';
import { ErroreApi } from './http.ts';

describe('errori del database', () => {
  it('il trigger limite_wallet diventa ErroreApi limite_wallet con messaggio pubblico', () => {
    const e = erroreDaDb({ message: 'limite_wallet', code: 'P0001', hint: '2' });
    expect(e).toBeInstanceOf(ErroreApi);
    expect(e).toMatchObject({ codice: 'limite_wallet' });
    expect((e as ErroreApi).messaggioPubblico).toContain('2');
  });
  it('gli altri errori diventano errori interni senza il messaggio originale', () => {
    const e = erroreDaDb({ message: 'duplicate key value 0xabc', code: '23505' });
    expect(e).not.toBeInstanceOf(ErroreApi);
    expect(e.name).toBe('ErroreDatabase');
    expect(e.message).not.toContain('0xabc');
    expect(e.message).toContain('23505');
  });
});
