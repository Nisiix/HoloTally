/** Rotte Pro di /api/dati: carte e pack seguiti, confronto del ritiro, carte salvate. Piano, validazione e isolamento via HTTP. */
import { beforeEach, describe, expect, it } from 'vitest';
import { attivaPro, rendiPro } from './d1.ts';
import { inserisciCarta, inserisciRegola } from './aiuti.ts';
import { corpo, creaBanco, type Banco } from './api.ts';

let b: Banco;
let pro: { cookie: string; id: string };
let free: { cookie: string; id: string };
let carta: number;

beforeEach(async () => {
  b = creaBanco();
  pro = await b.accedi('pro@esempio.it');
  free = await b.accedi('free@esempio.it');
  await attivaPro(b.db, true);
  await rendiPro(b.db, pro.id);
  carta = await inserisciCarta(b.db, { tokenId: '1', nome: 'Charizard', certificato: '12345678', valoreDichiaratoMicro: 100_000_000 });
  await inserisciRegola(b.db, { packSlug: 'pack-base', hash: 'h1', lettoIl: '2026-12-01T00:00:00.000Z', nome: 'Pack base' });
});

const codice = async (r: Response) => (await corpo<{ errore: { codice: string; massimo?: number } }>(r)).errore;

describe('Pro richiesto lato server: 403 limite_solo_pro per il Free', () => {
  it('ogni rotta che aggiunge, modifica o calcola', async () => {
    const UUID = '00000000-0000-4000-8000-000000000000';
    const rotte: [string, string, unknown?][] = [
      ['POST', '/api/dati/carte-seguite', { cartaId: 1 }],
      ['PUT', '/api/dati/carte-seguite/1', { sogliaDifferenzaPct: 30 }],
      ['POST', '/api/dati/pack-seguiti', { piattaforma: 'courtyard', packSlug: 'pack-base' }],
      ['GET', '/api/dati/ritiro/confronto?valoreEur=100'],
      ['POST', '/api/dati/carte-ritiro', { etichetta: 'x', valoreEur: 1 }],
      ['PUT', `/api/dati/carte-ritiro/${UUID}`, { etichetta: 'x', valoreEur: 1 }],
      ['GET', `/api/dati/carte-ritiro/${UUID}/confronto`],
    ];
    for (const [metodo, percorso, dati] of rotte) {
      const r = await b.richiesta(metodo, percorso, { cookie: free.cookie, corpo: dati });
      expect(r.status, `${metodo} ${percorso}`).toBe(403);
      expect((await codice(r)).codice).toBe('limite_solo_pro');
    }
  });

  it('elenchi ed eliminazioni restano disponibili in ogni piano (dopo il ritorno al Free)', async () => {
    for (const percorso of ['/api/dati/carte-seguite', '/api/dati/pack-seguiti', '/api/dati/carte-ritiro']) {
      const r = await b.richiesta('GET', percorso, { cookie: free.cookie });
      expect(r.status, percorso).toBe(200);
      expect(await corpo(r)).toEqual([]);
    }
    expect((await b.richiesta('DELETE', '/api/dati/carte-seguite/1', { cookie: free.cookie })).status).toBe(204);
    expect((await b.richiesta('DELETE', '/api/dati/pack-seguiti/courtyard/pack-base', { cookie: free.cookie })).status).toBe(204);
  });

  it('senza sessione: 401', async () => {
    for (const percorso of ['/api/dati/carte-seguite', '/api/dati/pack-seguiti', '/api/dati/carte-ritiro', '/api/dati/ritiro/confronto?valoreEur=1']) {
      expect((await b.richiesta('GET', percorso)).status, percorso).toBe(401);
    }
  });
});

describe('carte seguite', () => {
  it('segue, elenca con i dettagli, cambia la soglia e smette', async () => {
    const creata = await b.richiesta('POST', '/api/dati/carte-seguite', { cookie: pro.cookie, corpo: { cartaId: carta } });
    expect(creata.status).toBe(201);
    expect(await corpo(creata)).toMatchObject({
      carta_id: carta, soglia_differenza_pct: 20, carta: { id: carta, nome: 'Charizard', certificato: '12345678' }, ultima_vendita: null, differenza: null,
    });
    expect((await b.richiesta('PUT', `/api/dati/carte-seguite/${carta}`, { cookie: pro.cookie, corpo: { sogliaDifferenzaPct: null } })).status).toBe(204);
    const elenco = await corpo<{ soglia_differenza_pct: number | null }[]>(await b.richiesta('GET', '/api/dati/carte-seguite', { cookie: pro.cookie }));
    expect(elenco.map((r) => r.soglia_differenza_pct)).toEqual([null]);
    expect((await b.richiesta('PUT', '/api/dati/carte-seguite/999', { cookie: pro.cookie, corpo: { sogliaDifferenzaPct: 30 } })).status).toBe(404);
    expect((await b.richiesta('DELETE', `/api/dati/carte-seguite/${carta}`, { cookie: pro.cookie })).status).toBe(204);
    expect(await corpo(await b.richiesta('GET', '/api/dati/carte-seguite', { cookie: pro.cookie }))).toEqual([]);
  });

  it('validazione: id, soglia fuori dai limiti, carta inesistente', async () => {
    const casi: [string, string, unknown][] = [
      ['POST', '/api/dati/carte-seguite', { cartaId: 'uno' }],
      ['POST', '/api/dati/carte-seguite', { cartaId: carta, sogliaDifferenzaPct: 4 }],
      ['POST', '/api/dati/carte-seguite', { cartaId: carta, sogliaDifferenzaPct: 201 }],
      ['POST', '/api/dati/carte-seguite', { cartaId: carta, sogliaDifferenzaPct: 12.5 }],
      ['POST', '/api/dati/carte-seguite', { cartaId: 999_999 }],
      ['PUT', `/api/dati/carte-seguite/${carta}`, {}],
      ['PUT', '/api/dati/carte-seguite/abc', { sogliaDifferenzaPct: 30 }],
    ];
    for (const [metodo, percorso, dati] of casi) {
      const r = await b.richiesta(metodo, percorso, { cookie: pro.cookie, corpo: dati });
      expect(r.status, `${metodo} ${percorso} ${JSON.stringify(dati)}`).toBe(400);
      expect((await codice(r)).codice).toBe('input_non_valido');
    }
  });

  it('numero massimo raggiunto: 409 numero_massimo con il massimo', async () => {
    const ids: number[] = [];
    for (let i = 0; i < 100; i++) ids.push(await inserisciCarta(b.db, { tokenId: `m${i}` }));
    await b.db.prepare('insert into carte_seguite (utente, carta_id) select ?1, value from json_each(?2)').bind(pro.id, JSON.stringify(ids)).run();
    const r = await b.richiesta('POST', '/api/dati/carte-seguite', { cookie: pro.cookie, corpo: { cartaId: carta } });
    expect(r.status).toBe(409);
    expect(await codice(r)).toEqual({ codice: 'numero_massimo', massimo: 100 });
  });
});

describe('pack seguiti', () => {
  it('segue un pack noto, lo elenca e lo toglie; pack sconosciuto 404', async () => {
    const r = await b.richiesta('POST', '/api/dati/pack-seguiti', { cookie: pro.cookie, corpo: { piattaforma: 'courtyard', packSlug: 'pack-base' } });
    expect(r.status).toBe(201);
    expect(await corpo(r)).toEqual({
      piattaforma: 'courtyard', pack_slug: 'pack-base', creato: expect.any(String), nome: 'Pack base', ultima_modifica: '2026-12-01T00:00:00.000Z',
    });
    const ignoto = await b.richiesta('POST', '/api/dati/pack-seguiti', { cookie: pro.cookie, corpo: { piattaforma: 'courtyard', packSlug: 'ignoto' } });
    expect(ignoto.status).toBe(404);
    for (const dati of [{ piattaforma: 'altra', packSlug: 'pack-base' }, { piattaforma: 'courtyard', packSlug: 'con spazi' }]) {
      expect((await b.richiesta('POST', '/api/dati/pack-seguiti', { cookie: pro.cookie, corpo: dati })).status).toBe(400);
    }
    expect((await b.richiesta('DELETE', '/api/dati/pack-seguiti/courtyard/pack-base', { cookie: pro.cookie })).status).toBe(204);
    expect(await corpo(await b.richiesta('GET', '/api/dati/pack-seguiti', { cookie: pro.cookie }))).toEqual([]);
  });
});

describe('costo di ritiro: confronto e carte salvate', () => {
  it('confronto per un valore: piattaforme senza tariffa "tariffa_non_disponibile"', async () => {
    await b.db.prepare(`insert into tariffe_ritiro (piattaforma, spedizione_eur, fonte, valido_dal) values ('beezie', 15, 'pagina', '2026-12-01')`).run();
    const r = await b.richiesta('GET', '/api/dati/ritiro/confronto?valoreEur=200.50', { cookie: pro.cookie });
    expect(r.status).toBe(200);
    const confronto = await corpo<{ valoreEur: number; paese: string; voci: { piattaforma: string; stato: string }[] }>(r);
    expect(confronto.valoreEur).toBe(200.5);
    expect(confronto.paese).toBe('IT');
    expect(confronto.voci.map((v) => `${v.piattaforma}:${v.stato}`)).toEqual([
      'collector_crypt:tariffa_non_disponibile', 'courtyard:tariffa_non_disponibile', 'phygitals:tariffa_non_disponibile', 'beezie:disponibile',
    ]);
    for (const q of ['', '?valoreEur=-1', '?valoreEur=abc', '?valoreEur=2000000', '?valoreEur=1&paese=it']) {
      expect((await b.richiesta('GET', `/api/dati/ritiro/confronto${q}`, { cookie: pro.cookie })).status, q).toBe(400);
    }
  });

  it('carte salvate: crea, modifica, confronta, elimina; isolamento tra utenti', async () => {
    const creata = await b.richiesta('POST', '/api/dati/carte-ritiro', { cookie: pro.cookie, corpo: { cartaId: carta, valoreEur: 120 } });
    expect(creata.status).toBe(201);
    const riga = await corpo<{ id: string; nome: string; valore_eur: number }>(creata);
    expect(riga).toMatchObject({ carta_id: carta, etichetta: null, nome: 'Charizard', valore_eur: 120 });
    expect((await b.richiesta('PUT', `/api/dati/carte-ritiro/${riga.id}`, { cookie: pro.cookie, corpo: { etichetta: 'Mia', valoreEur: 130 } })).status).toBe(204);
    const confronto = await corpo<{ valoreEur: number }>(await b.richiesta('GET', `/api/dati/carte-ritiro/${riga.id}/confronto`, { cookie: pro.cookie }));
    expect(confronto.valoreEur).toBe(130);
    // Un altro utente Pro non vede, non modifica, non confronta e non elimina.
    await rendiPro(b.db, free.id);
    expect(await corpo(await b.richiesta('GET', '/api/dati/carte-ritiro', { cookie: free.cookie }))).toEqual([]);
    expect((await b.richiesta('PUT', `/api/dati/carte-ritiro/${riga.id}`, { cookie: free.cookie, corpo: { etichetta: 'x', valoreEur: 1 } })).status).toBe(404);
    expect((await b.richiesta('GET', `/api/dati/carte-ritiro/${riga.id}/confronto`, { cookie: free.cookie })).status).toBe(404);
    expect((await b.richiesta('DELETE', `/api/dati/carte-ritiro/${riga.id}`, { cookie: free.cookie })).status).toBe(204);
    expect(await corpo<unknown[]>(await b.richiesta('GET', '/api/dati/carte-ritiro', { cookie: pro.cookie }))).toHaveLength(1);
    expect((await b.richiesta('DELETE', `/api/dati/carte-ritiro/${riga.id}`, { cookie: pro.cookie })).status).toBe(204);
    expect(await corpo(await b.richiesta('GET', '/api/dati/carte-ritiro', { cookie: pro.cookie }))).toEqual([]);
  });

  it('validazione delle carte salvate', async () => {
    for (const dati of [{ valoreEur: 10 }, { etichetta: 'x' }, { etichetta: 'x', valoreEur: -1 }, { etichetta: 'x'.repeat(81), valoreEur: 1 },
      { cartaId: 0, valoreEur: 1 }, { etichetta: 'x', valoreEur: '10' }]) {
      const r = await b.richiesta('POST', '/api/dati/carte-ritiro', { cookie: pro.cookie, corpo: dati });
      expect(r.status, JSON.stringify(dati)).toBe(400);
    }
    expect((await b.richiesta('PUT', '/api/dati/carte-ritiro/non-uuid', { cookie: pro.cookie, corpo: { etichetta: 'x', valoreEur: 1 } })).status).toBe(400);
  });
});
