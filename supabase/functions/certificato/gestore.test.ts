import { beforeEach, describe, expect, it } from 'vitest';
import { creaGestoreCertificato, type CachePsa, type CartaCertificato, type Certificato } from './gestore.ts';
import { BASE, contatoreInMemoria, leggi, richiesta } from '../_shared/per-i-test.ts';

const ORA = new Date('2026-12-14T10:00:00Z');
const RISPOSTA_PSA = {
  PSACert: {
    CertNumber: '12345678', SpecID: 1, Year: '1999', Brand: 'POKEMON GAME', Category: 'TCG CARDS', CardNumber: '4',
    Subject: 'CHARIZARD-HOLO', Variety: '1ST EDITION', GradeDescription: 'GEM MT 10', CardGrade: 'GEM MT 10',
    TotalPopulation: 121, PopulationHigher: 0, LabelType: 'LighthouseLabel',
  },
};
const CERTIFICATO: Certificato = {
  grader: 'PSA', numero: '12345678', anno: '1999', marca: 'POKEMON GAME', categoria: 'TCG CARDS', numeroCarta: '4',
  soggetto: 'CHARIZARD-HOLO', varieta: '1ST EDITION', voto: 'GEM MT 10', descrizioneVoto: 'GEM MT 10', popolazione: 121, popolazioneSuperiore: 0,
};
const CARTE: CartaCertificato[] = [{ id: 7, piattaforma: 'collector_crypt', nome: 'Charizard', voto: '10' }];

let memoria: Map<string, { certificato: Certificato | null; lettoIl: string }>;
let chiamatePsa: { url: string; auth: string | null }[];
let rispostaPsa: () => Response;
let cacheRotta: boolean;

const cache: CachePsa = {
  leggi: async (n) => { if (cacheRotta) throw new Error('tabella mancante'); return memoria.get(n) ?? null; },
  salva: async (n, certificato, lettoIl) => { if (cacheRotta) throw new Error('tabella mancante'); memoria.set(n, { certificato, lettoIl }); },
};

function prepara(o: { token?: string | undefined; carte?: CartaCertificato[] } = {}) {
  const contatore = contatoreInMemoria();
  return creaGestoreCertificato({
    ...BASE,
    contatore,
    sale: 'sale',
    psaToken: 'token' in o ? o.token : 'psa-token',
    fetch: async (url, init) => {
      chiamatePsa.push({ url: String(url), auth: new Headers(init?.headers).get('authorization') });
      return rispostaPsa();
    },
    carteDaCertificato: async (grader, numero) => (grader === 'PSA' && numero === '12345678' ? (o.carte ?? CARTE) : []),
    cache,
    ora: () => ORA,
  });
}
const chiedi = (g: (r: Request) => Promise<Response>, query: string, ip = '1.1.1.1') =>
  g(richiesta('GET', undefined, { url: `https://p.supabase.co/functions/v1/certificato?${query}`, intestazioni: { 'cf-connecting-ip': ip } })).then(leggi);

beforeEach(() => {
  memoria = new Map();
  chiamatePsa = [];
  rispostaPsa = () => Response.json(RISPOSTA_PSA);
  cacheRotta = false;
});

describe('GET certificato', () => {
  it('unisce le carte indicizzate e il certificato PSA, e salva la risposta in cache', async () => {
    const g = prepara();
    const { stato, corpo } = await chiedi(g, 'grader=PSA&numero=12345678');
    expect(stato).toBe(200);
    expect(corpo).toEqual({ certificato: CERTIFICATO, carte: CARTE });
    expect(chiamatePsa).toEqual([{ url: 'https://api.psacard.com/publicapi/cert/GetByCertNumber/12345678', auth: 'bearer psa-token' }]);
    expect(memoria.get('12345678')).toEqual({ certificato: CERTIFICATO, lettoIl: ORA.toISOString() });
  });
  it('usa la cache recente senza chiamare PSA', async () => {
    memoria.set('12345678', { certificato: CERTIFICATO, lettoIl: '2026-12-01T00:00:00Z' });
    const { corpo } = await chiedi(prepara(), 'grader=psa&numero=12345678');
    expect(corpo.certificato).toEqual(CERTIFICATO);
    expect(chiamatePsa).toHaveLength(0);
  });
  it('rilegge da PSA una cache vecchia', async () => {
    memoria.set('12345678', { certificato: CERTIFICATO, lettoIl: '2026-10-01T00:00:00Z' });
    await chiedi(prepara(), 'grader=PSA&numero=12345678');
    expect(chiamatePsa).toHaveLength(1);
  });
  it('un certificato inesistente dà null, salvato in cache per un giorno', async () => {
    rispostaPsa = () => Response.json({ IsValidRequest: true, ServerMessage: 'No data found' });
    const g = prepara();
    expect((await chiedi(g, 'grader=PSA&numero=99999')).corpo).toEqual({ certificato: null, carte: [] });
    expect(memoria.get('99999')).toEqual({ certificato: null, lettoIl: ORA.toISOString() });
    await chiedi(g, 'grader=PSA&numero=99999');
    expect(chiamatePsa).toHaveLength(1);
  });
  it('se PSA non risponde o supera il limite: certificato null, nessuna cache, le carte restano', async () => {
    rispostaPsa = () => new Response('limite', { status: 429 });
    const { stato, corpo } = await chiedi(prepara(), 'grader=PSA&numero=12345678');
    expect(stato).toBe(200);
    expect(corpo).toEqual({ certificato: null, carte: CARTE });
    expect(memoria.size).toBe(0);
  });
  it('senza token PSA restituisce solo le carte indicizzate', async () => {
    const { corpo } = await chiedi(prepara({ token: undefined }), 'grader=PSA&numero=12345678');
    expect(corpo).toEqual({ certificato: null, carte: CARTE });
    expect(chiamatePsa).toHaveLength(0);
  });
  it('una cache non disponibile non blocca la ricerca', async () => {
    cacheRotta = true;
    const { corpo } = await chiedi(prepara(), 'grader=PSA&numero=12345678');
    expect(corpo.certificato).toEqual(CERTIFICATO);
  });
  it('valida grader e numero (solo cifre, 5-12)', async () => {
    const g = prepara();
    for (const q of ['grader=PSA&numero=1234', 'grader=PSA&numero=1234567890123', 'grader=PSA&numero=12a45', 'grader=BGS&numero=12345', 'numero=12345', 'grader=PSA']) {
      const r = await chiedi(g, q);
      expect(r.corpo.errore.codice).toBe('input_non_valido');
    }
    expect(chiamatePsa).toHaveLength(0);
  });
  it("al massimo 5 richieste all'ora per IP", async () => {
    const g = prepara();
    for (let i = 0; i < 5; i++) expect((await chiedi(g, 'grader=PSA&numero=12345678')).stato).toBe(200);
    expect((await chiedi(g, 'grader=PSA&numero=12345678')).corpo.errore.codice).toBe('troppe_richieste');
  });
  it('accetta anche POST con { grader, numero } nel corpo (comodo con supabase.functions.invoke)', async () => {
    const g = prepara();
    const r = await leggi(await g(richiesta('POST', { grader: 'PSA', numero: '12345678' }, { intestazioni: { 'cf-connecting-ip': '9.9.9.9' } })));
    expect(r.corpo).toEqual({ certificato: CERTIFICATO, carte: CARTE });
    const errato = await leggi(await g(richiesta('POST', { numero: 'abc' }, { intestazioni: { 'cf-connecting-ip': '9.9.9.9' } })));
    expect(errato.corpo.errore.codice).toBe('input_non_valido');
  });
  it('rifiuta gli altri metodi', async () => {
    const r = await prepara()(richiesta('PUT', {}, { url: 'https://p.supabase.co/functions/v1/certificato?grader=PSA&numero=12345' }));
    expect(r.status).toBe(405);
  });
});
