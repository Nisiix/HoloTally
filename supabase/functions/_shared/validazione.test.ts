import { describe, expect, it } from 'vitest';
import { eUuid, leggiCorpoJson, sceltaObbligatoria, testoFacoltativo, testoObbligatorio } from './validazione.ts';
import { ErroreApi } from './http.ts';

const post = (corpo: string) => new Request('https://f.example', { method: 'POST', body: corpo });

describe('validazione degli input', () => {
  it('legge un oggetto JSON', async () => {
    expect(await leggiCorpoJson(post('{"a":1}'))).toEqual({ a: 1 });
  });
  it('un corpo vuoto equivale a un oggetto vuoto', async () => {
    expect(await leggiCorpoJson(post(''))).toEqual({});
  });
  it('rifiuta JSON non valido, non oggetti e corpi troppo grandi', async () => {
    await expect(leggiCorpoJson(post('{'))).rejects.toMatchObject({ codice: 'input_non_valido' });
    await expect(leggiCorpoJson(post('[1]'))).rejects.toBeInstanceOf(ErroreApi);
    await expect(leggiCorpoJson(post('"x"'))).rejects.toBeInstanceOf(ErroreApi);
    await expect(leggiCorpoJson(post(JSON.stringify({ a: 'x'.repeat(200) })), 100)).rejects.toMatchObject({ codice: 'input_non_valido' });
  });
  it('testoObbligatorio controlla tipo, spazi, lunghezza e formato', () => {
    expect(testoObbligatorio({ a: '  ciao ' }, 'a', { max: 10 })).toBe('ciao');
    expect(() => testoObbligatorio({}, 'a', { max: 10 })).toThrow(ErroreApi);
    expect(() => testoObbligatorio({ a: 3 }, 'a', { max: 10 })).toThrow(ErroreApi);
    expect(() => testoObbligatorio({ a: '   ' }, 'a', { max: 10 })).toThrow(ErroreApi);
    expect(() => testoObbligatorio({ a: 'x'.repeat(11) }, 'a', { max: 10 })).toThrow(ErroreApi);
    expect(() => testoObbligatorio({ a: 'abc' }, 'a', { max: 10, formato: /^\d+$/ })).toThrow(ErroreApi);
  });
  it('testoFacoltativo accetta assente, null o vuoto', () => {
    expect(testoFacoltativo({}, 'a', { max: 5 })).toBeNull();
    expect(testoFacoltativo({ a: null }, 'a', { max: 5 })).toBeNull();
    expect(testoFacoltativo({ a: '  ' }, 'a', { max: 5 })).toBeNull();
    expect(testoFacoltativo({ a: ' x ' }, 'a', { max: 5 })).toBe('x');
    expect(() => testoFacoltativo({ a: 'troppo lungo' }, 'a', { max: 5 })).toThrow(ErroreApi);
  });
  it('sceltaObbligatoria accetta solo i valori previsti', () => {
    expect(sceltaObbligatoria({ i: 'mese' }, 'i', ['mese', 'anno'] as const)).toBe('mese');
    expect(() => sceltaObbligatoria({ i: 'settimana' }, 'i', ['mese', 'anno'] as const)).toThrow(ErroreApi);
  });
  it('eUuid riconosce gli UUID', () => {
    expect(eUuid('00000000-0000-4000-8000-00000000000a')).toBe(true);
    expect(eUuid('non-uuid')).toBe(false);
  });
});
