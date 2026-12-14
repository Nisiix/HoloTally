import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import it_ from './it.json';
import en from './en.json';

type Albero = { [k: string]: unknown };

function chiavi(o: unknown, prefisso = ''): string[] {
  if (Array.isArray(o)) return [`${prefisso}[${o.length}]`, ...o.flatMap((v, i) => chiavi(v, `${prefisso}[${i}]`))];
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => chiavi(v, prefisso ? `${prefisso}.${k}` : k));
  return [prefisso];
}

function testi(o: unknown): string[] {
  if (typeof o === 'string') return [o];
  if (Array.isArray(o)) return o.flatMap(testi);
  if (o && typeof o === 'object') return Object.values(o).flatMap(testi);
  return [];
}

function fileSorgente(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return fileSorgente(p);
    return /\.(vue|ts)$/.test(f) && !f.endsWith('.test.ts') ? [p] : [];
  });
}

function esiste(albero: Albero, chiave: string): boolean {
  let nodo: unknown = albero;
  for (const parte of chiave.split('.')) {
    if (!nodo || typeof nodo !== 'object' || !(parte in nodo)) return false;
    nodo = (nodo as Albero)[parte];
  }
  return nodo !== undefined;
}

describe('file di traduzione', () => {
  it('italiano e inglese hanno le stesse chiavi', () => {
    expect(chiavi(en).sort()).toEqual(chiavi(it_).sort());
  });

  it('nessun testo vuoto e nessun carattere riservato di vue-i18n (@ e |)', () => {
    for (const testo of [...testi(it_), ...testi(en)]) {
      expect(testo.trim(), testo).not.toBe('');
      expect(testo, testo).not.toMatch(/[@|]/);
    }
  });

  it('nessun linguaggio promozionale del gioco (docs/VINCOLI-LEGALI.md)', () => {
    const vietateIt = /\b(vinci|vincere|vincita|vincite|conviene|convenienza|occasione|occasioni|affare|jackpot|fortunat[oai]|imperdibile)\b/i;
    const vietateEn = /\b(win|wins|winning|winner|bargain|deal|deals|jackpot|lucky|worth it|don't miss)\b/i;
    for (const testo of testi(it_)) expect(testo, testo).not.toMatch(vietateIt);
    for (const testo of testi(en)) expect(testo, testo).not.toMatch(vietateEn);
  });

  it('nessun invito a comprare o aprire pack', () => {
    const inviti = /\b(compra (ora|subito)|apri (ora|subito|un pack)|buy now|open (a pack|now))\b/i;
    for (const testo of [...testi(it_), ...testi(en)]) expect(testo, testo).not.toMatch(inviti);
  });

  it('ogni chiave t(\'…\') usata nel codice esiste nei file di traduzione', () => {
    const radice = resolve(__dirname, '..');
    const mancanti: string[] = [];
    for (const file of fileSorgente(radice)) {
      const sorgente = readFileSync(file, 'utf8');
      for (const m of sorgente.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        const chiave = m[1]!;
        if (!esiste(it_ as Albero, chiave) || !esiste(en as Albero, chiave)) mancanti.push(`${file.slice(radice.length)}: ${chiave}`);
      }
    }
    expect(mancanti).toEqual([]);
  });
});
