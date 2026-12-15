/**
 * Funzioni Pro del repository: carte e pack seguiti, confronto del costo di ritiro e carte salvate.
 * Ogni funzione chiama la rotta di /api/dati (worker/src/rotte/dati.ts) con il metodo, la query e il
 * corpo che l'API valida; le righe in snake_case diventano camelCase, i calcoli di core restano tali.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  aggiornaCartaRitiro,
  confrontaRitiro,
  confrontoCartaRitiro,
  elencaCarteRitiro,
  elencaCarteSeguite,
  elencaPackSeguiti,
  eliminaCartaRitiro,
  impostaSogliaCarta,
  salvaCartaRitiro,
  seguiCarta,
  seguiPack,
  smettiDiSeguireCarta,
  smettiDiSeguirePack,
} from './dati.ts';
import { CONFRONTO_RITIRO as CONFRONTO, RIGA_CARTA_SEGUITA } from '../test/fixture-pro.ts';

interface Chiamata {
  metodo: string;
  url: string;
  corpo: unknown;
}

function simula(risposte: (url: string, metodo: string) => unknown = () => null) {
  const chiamate: Chiamata[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? 'GET';
      chiamate.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
      const r = risposte(url, metodo);
      if (r instanceof Response) return r;
      return r === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(r), { status: r === null ? 200 : 201 });
    }),
  );
  return chiamate;
}


const ID = '00000000-0000-4000-8000-0000000000aa';

describe('carte seguite', () => {
  it('elenco convertito in camelCase, con differenza e fonte di ogni prezzo', async () => {
    const chiamate = simula(() => [RIGA_CARTA_SEGUITA]);
    const [c] = await elencaCarteSeguite();
    expect(c).toMatchObject({
      cartaId: 7,
      sogliaDifferenzaPct: 20,
      carta: { id: 7, nome: 'Charizard', certificato: '12345678', valoreDichiaratoMicro: 100_000_000, proprietario: RIGA_CARTA_SEGUITA.carta.proprietario },
      ultimaVendita: { prezzoMicro: 120_000_000, piattaforma: 'courtyard', tipo: 'vendita' },
      differenza: { differenzaPct: 30, minimoMicro: 100_000_000 },
    });
    expect(c?.differenza?.prezzi.map((p) => p.fonte)).toEqual(['valore_dichiarato', 'vendita']);
    expect(chiamate).toEqual([{ metodo: 'GET', url: '/api/dati/carte-seguite', corpo: undefined }]);
  });

  it('senza vendita né differenza, e prezzi con dati non validi scartati', async () => {
    simula(() => [
      {
        ...RIGA_CARTA_SEGUITA,
        soglia_differenza_pct: null,
        ultima_vendita: null,
        differenza: { ...RIGA_CARTA_SEGUITA.differenza, prezzi: [{ piattaforma: 'sconosciuta', micro: 1, fonte: 'vendita', il: 'x' }] },
      },
      { ...RIGA_CARTA_SEGUITA, carta_id: 8, differenza: null },
    ]);
    const [a, b] = await elencaCarteSeguite();
    expect(a?.sogliaDifferenzaPct).toBeNull();
    expect(a?.ultimaVendita).toBeNull();
    expect(a?.differenza).toBeNull();
    expect(b?.differenza).toBeNull();
  });

  it('segui con o senza soglia, cambia la soglia (anche spenta), smetti di seguire', async () => {
    const chiamate = simula((_url, metodo) => (metodo === 'POST' ? RIGA_CARTA_SEGUITA : undefined));
    expect((await seguiCarta(7))?.cartaId).toBe(7);
    await seguiCarta(7, 35);
    await impostaSogliaCarta(7, 50);
    await impostaSogliaCarta(7, null);
    await smettiDiSeguireCarta(7);
    expect(chiamate).toEqual([
      { metodo: 'POST', url: '/api/dati/carte-seguite', corpo: { cartaId: 7 } },
      { metodo: 'POST', url: '/api/dati/carte-seguite', corpo: { cartaId: 7, sogliaDifferenzaPct: 35 } },
      { metodo: 'PUT', url: '/api/dati/carte-seguite/7', corpo: { sogliaDifferenzaPct: 50 } },
      { metodo: 'PUT', url: '/api/dati/carte-seguite/7', corpo: { sogliaDifferenzaPct: null } },
      { metodo: 'DELETE', url: '/api/dati/carte-seguite/7', corpo: undefined },
    ]);
  });

  it('Free: limite_solo_pro; oltre il massimo: numero_massimo con il massimo del piano', async () => {
    simula(() => new Response(JSON.stringify({ errore: { codice: 'limite_solo_pro' } }), { status: 403 }));
    await expect(seguiCarta(7)).rejects.toMatchObject({ codice: 'limite_solo_pro' });
    simula(() => new Response(JSON.stringify({ errore: { codice: 'numero_massimo', massimo: 100 } }), { status: 409 }));
    await expect(seguiCarta(7)).rejects.toMatchObject({ codice: 'numero_massimo', massimo: 100 });
  });
});

describe('pack seguiti', () => {
  it('elenco, segui (pack sconosciuto: non_trovato), smetti di seguire con lo slug nell\'URL', async () => {
    const riga = { piattaforma: 'courtyard', pack_slug: 'base.v2', creato: '2026-12-01T00:00:00Z', nome: 'Pack base', ultima_modifica: '2026-12-14T00:00:00Z' };
    const chiamate = simula((_url, metodo) => (metodo === 'GET' ? [riga, { ...riga, pack_slug: 'nuovo', nome: null, ultima_modifica: null }] : metodo === 'POST' ? riga : undefined));
    const elenco = await elencaPackSeguiti();
    expect(elenco).toEqual([
      { piattaforma: 'courtyard', packSlug: 'base.v2', creato: riga.creato, nome: 'Pack base', ultimaModifica: riga.ultima_modifica },
      { piattaforma: 'courtyard', packSlug: 'nuovo', creato: riga.creato, nome: null, ultimaModifica: null },
    ]);
    expect((await seguiPack('courtyard', 'base.v2'))?.nome).toBe('Pack base');
    await smettiDiSeguirePack('courtyard', 'base.v2');
    expect(chiamate.slice(1)).toEqual([
      { metodo: 'POST', url: '/api/dati/pack-seguiti', corpo: { piattaforma: 'courtyard', packSlug: 'base.v2' } },
      { metodo: 'DELETE', url: '/api/dati/pack-seguiti/courtyard/base.v2', corpo: undefined },
    ]);
    simula(() => new Response(JSON.stringify({ errore: { codice: 'non_trovato' } }), { status: 404 }));
    await expect(seguiPack('courtyard', 'manca')).rejects.toMatchObject({ codice: 'non_trovato' });
  });
});


describe('costo di ritiro (Pro)', () => {
  it('confronto per un valore: ordine fisso dell\'API, voci senza costo valido mai con numeri inventati', async () => {
    const chiamate = simula(() => CONFRONTO);
    const c = await confrontaRitiro(150.5);
    expect(c.valoreEur).toBe(150);
    expect(c.voci.map((v) => v.piattaforma)).toEqual(['collector_crypt', 'courtyard', 'phygitals', 'beezie']);
    expect(c.voci.map((v) => v.stato)).toEqual(['tariffa_non_disponibile', 'disponibile', 'tariffa_non_disponibile', 'tariffa_non_disponibile']);
    expect(c.voci[1]).toMatchObject({ tariffa: { validoDal: '2026-11-01', fonte: 'courtyard.io' }, costo: { totaleEur: 65.4 } });
    expect(c.voci[0]).toEqual({ piattaforma: 'collector_crypt', stato: 'tariffa_non_disponibile' });
    expect(chiamate[0]?.url).toBe('/api/dati/ritiro/confronto?valoreEur=150.5&paese=IT');
  });

  it('il valore nella query ha al massimo due decimali', async () => {
    const chiamate = simula(() => CONFRONTO);
    await confrontaRitiro(0.1 + 0.2);
    await confrontaRitiro(99.999);
    expect(chiamate.map((c) => c.url)).toEqual([
      '/api/dati/ritiro/confronto?valoreEur=0.3&paese=IT',
      '/api/dati/ritiro/confronto?valoreEur=100&paese=IT',
    ]);
  });

  it('carte salvate: elenco, salva, modifica, elimina, confronto della carta salvata', async () => {
    const riga = { id: ID, carta_id: null, etichetta: 'Mew PSA 10', nome: null, valore_eur: 250, creato: '2026-12-01T00:00:00Z', aggiornato: '2026-12-02T00:00:00Z' };
    const chiamate = simula((url, metodo) => {
      if (url.includes('/confronto')) return CONFRONTO;
      if (metodo === 'GET') return [riga, { ...riga, id: 'altro', carta_id: 7, etichetta: null, nome: 'Charizard' }];
      if (metodo === 'POST') return riga;
      return undefined;
    });
    const elenco = await elencaCarteRitiro();
    expect(elenco[0]).toEqual({ id: ID, cartaId: null, etichetta: 'Mew PSA 10', nome: null, valoreEur: 250, creato: riga.creato, aggiornato: riga.aggiornato });
    expect(elenco[1]).toMatchObject({ cartaId: 7, nome: 'Charizard' });
    expect((await salvaCartaRitiro({ cartaId: null, etichetta: 'Mew PSA 10', valoreEur: 250 })).id).toBe(ID);
    await aggiornaCartaRitiro(ID, { cartaId: 7, etichetta: null, valoreEur: 300 });
    await eliminaCartaRitiro(ID);
    expect((await confrontoCartaRitiro(ID)).voci).toHaveLength(4);
    expect(chiamate.slice(1)).toEqual([
      { metodo: 'POST', url: '/api/dati/carte-ritiro', corpo: { cartaId: null, etichetta: 'Mew PSA 10', valoreEur: 250 } },
      { metodo: 'PUT', url: `/api/dati/carte-ritiro/${ID}`, corpo: { cartaId: 7, etichetta: null, valoreEur: 300 } },
      { metodo: 'DELETE', url: `/api/dati/carte-ritiro/${ID}`, corpo: undefined },
      { metodo: 'GET', url: `/api/dati/carte-ritiro/${ID}/confronto?paese=IT`, corpo: undefined },
    ]);
  });
});
