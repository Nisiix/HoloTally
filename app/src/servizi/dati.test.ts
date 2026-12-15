/**
 * Ogni funzione del repository chiama la rotta giusta di /api/dati (worker/src/rotte/dati.ts)
 * con il metodo, la query e il corpo che l'API valida, e converte le righe in snake_case.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  aggiornaLimite,
  aggiungiWalletSolaLettura,
  avviaProva,
  carteConCertificato,
  carteDellUtente,
  creaLimite,
  eliminaLimite,
  elencaLimiti,
  elencaWallet,
  esportaDati,
  impostaProForzato,
  leggiAbbonamento,
  leggiCambi,
  leggiCarta,
  leggiMovimenti,
  leggiPiano,
  leggiPreferenze,
  leggiProAttivo,
  leggiRegole,
  leggiTariffe,
  PAGINA_REGOLE,
  passaggiCarta,
  regolaAttuale,
  rimuoviIscrizionePush,
  rimuoviWallet,
  rinominaWallet,
  salvaIscrizionePush,
  salvaPreferenze,
} from './dati.ts';

interface Chiamata {
  metodo: string;
  url: string;
  corpo: unknown;
}

/** Sostituisce fetch: `risposte` dà il corpo JSON (o una Response) per ogni URL. */
function simula(risposte: (url: string, metodo: string) => unknown = () => null) {
  const chiamate: Chiamata[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? 'GET';
      chiamate.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
      expect(init?.credentials).toBe('same-origin');
      const r = risposte(url, metodo);
      if (r instanceof Response) return r;
      return r === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(r), { status: 200 });
    }),
  );
  return chiamate;
}

const carta = { id: 7, piattaforma: 'courtyard', chain: 'polygon', contratto: '0xc', token_id: '1', nome: 'Pikachu', valore_dichiarato_micro: 5_000_000, metadati: {} };

describe('repository dei dati sull\'API del Worker', () => {
  it('dati pubblici: pro attivo, cambi, carte, certificati, regole, tariffe', async () => {
    const chiamate = simula((url) => {
      if (url.startsWith('/api/dati/pro-attivo')) return { proAttivo: true };
      if (url.startsWith('/api/dati/cambi')) return [{ giorno: '2026-10-31', eur_per_usd: 0.9 }, { giorno: '2026-11-03', eur_per_usd: 0.92 }];
      if (url.endsWith('/passaggi')) return [{ id: 1, carta_id: 7, data: '2026-11-01T00:00:00Z', tipo: 'acquisto_pack', prezzo_micro: 1 }];
      if (url.startsWith('/api/dati/carte/')) return carta;
      if (url.startsWith('/api/dati/certificati/')) return [carta];
      if (url.startsWith('/api/dati/regole/')) return null;
      if (url.startsWith('/api/dati/tariffe-ritiro')) return [{ id: 1, piattaforma: 'courtyard', paese: 'IT', spedizione_eur: 10 }];
      return [];
    });
    expect(await leggiProAttivo()).toBe(true);
    const cambi = await leggiCambi('2026-11-03T10:00:00Z');
    expect(cambi.get('2026-11-03')).toBe(0.92);
    expect((await leggiCarta(7))?.nome).toBe('Pikachu');
    expect(await passaggiCarta(7)).toHaveLength(1);
    expect((await carteConCertificato('12345678'))[0]?.valoreDichiaratoMicro).toBe(5_000_000);
    expect(await regolaAttuale('courtyard', 'pack base')).toBeNull();
    expect((await leggiTariffe())[0]?.spedizioneEur).toBe(10);
    expect(chiamate.map((c) => `${c.metodo} ${c.url}`)).toEqual([
      'GET /api/dati/pro-attivo',
      'GET /api/dati/cambi?dal=2026-11-03',
      'GET /api/dati/carte/7',
      'GET /api/dati/carte/7/passaggi',
      'GET /api/dati/certificati/12345678/carte',
      'GET /api/dati/regole/courtyard/pack%20base',
      'GET /api/dati/tariffe-ritiro?paese=IT',
    ]);
  });

  it('senza cambi risponde cambi_mancanti', async () => {
    simula(() => []);
    await expect(leggiCambi()).rejects.toMatchObject({ codice: 'cambi_mancanti' });
  });

  it('regole a pagine con limite e offset finché una pagina non è piena', async () => {
    const regola = (id: number) => ({ id, piattaforma: 'courtyard', pack_slug: 'p', nome: 'P', url_fonte: 'https://x', letto_il: '2026-11-01T00:00:00Z', hash: 'h' });
    const chiamate = simula((url) => (url.includes('offset=0') ? Array.from({ length: PAGINA_REGOLE }, (_, i) => regola(i)) : [regola(-1)]));
    expect(await leggiRegole()).toHaveLength(PAGINA_REGOLE + 1);
    expect(chiamate.map((c) => c.url)).toEqual([
      `/api/dati/regole?limite=${PAGINA_REGOLE}&offset=0`,
      `/api/dati/regole?limite=${PAGINA_REGOLE}&offset=${PAGINA_REGOLE}`,
    ]);
  });

  it('piano, abbonamento, prova ed esportazione', async () => {
    const chiamate = simula((url) => {
      if (url.endsWith('/piano')) return { piano: 'pro' };
      if (url.endsWith('/abbonamento')) return { stato: 'active', intervallo: 'anno', scadenza: null, prova_fino: null, prova_usata: true };
      if (url.endsWith('/prova')) return { provaFino: '2026-12-28T00:00:00.000Z' };
      return { utente: { email: 'a@b.c' } };
    });
    expect(await leggiPiano()).toEqual({ piano: 'pro', accountTest: false, proForzato: false });
    expect(await leggiAbbonamento()).toMatchObject({ stato: 'active', intervallo: 'anno', provaUsata: true });
    expect(await avviaProva()).toBe('2026-12-28T00:00:00.000Z');
    expect(await esportaDati()).toEqual({ utente: { email: 'a@b.c' } });
    expect(chiamate.map((c) => `${c.metodo} ${c.url}`)).toEqual([
      'GET /api/dati/piano',
      'GET /api/dati/abbonamento',
      'POST /api/dati/prova',
      'GET /api/dati/esportazione',
    ]);
  });

  it('piano di un account di test: stato del Pro forzato e interruttore', async () => {
    const chiamate = simula((url, metodo) => {
      if (url.endsWith('/piano')) return { piano: 'pro', accountTest: true, proForzato: true };
      if (metodo === 'PUT') return { proForzato: false };
      return undefined;
    });
    expect(await leggiPiano()).toEqual({ piano: 'pro', accountTest: true, proForzato: true });
    expect(await impostaProForzato(false)).toBe(false);
    expect(chiamate).toEqual([
      { metodo: 'GET', url: '/api/dati/piano', corpo: undefined },
      { metodo: 'PUT', url: '/api/dati/account-test', corpo: { proForzato: false } },
    ]);
  });

  it('piano con valori inattesi: Free e nessun account di test', async () => {
    simula(() => ({ piano: 'oro', accountTest: 'sì', proForzato: 1 }));
    expect(await leggiPiano()).toEqual({ piano: 'free', accountTest: false, proForzato: false });
  });

  it('wallet: elenco, aggiunta in sola lettura, nuova etichetta, rimozione', async () => {
    const riga = { id: '00000000-0000-4000-8000-000000000001', famiglia: 'evm', indirizzo: '0xabc', etichetta: null, stato: 'sola_lettura', creato: '2026-11-01T00:00:00Z' };
    const chiamate = simula((_url, metodo) => (metodo === 'GET' ? [riga] : metodo === 'POST' ? riga : undefined));
    expect((await elencaWallet())[0]).toMatchObject({ indirizzo: '0xabc', stato: 'sola_lettura' });
    expect(await aggiungiWalletSolaLettura('evm', '0xabc', 'Principale')).toMatchObject({ id: riga.id });
    await rinominaWallet(riga.id, null);
    await rimuoviWallet(riga.id);
    expect(chiamate).toEqual([
      { metodo: 'GET', url: '/api/dati/wallet', corpo: undefined },
      { metodo: 'POST', url: '/api/dati/wallet', corpo: { famiglia: 'evm', indirizzo: '0xabc', etichetta: 'Principale' } },
      { metodo: 'PATCH', url: `/api/dati/wallet/${riga.id}`, corpo: { etichetta: null } },
      { metodo: 'DELETE', url: `/api/dati/wallet/${riga.id}`, corpo: undefined },
    ]);
  });

  it('wallet duplicato o oltre il limite: codice dell\'API', async () => {
    simula(() => new Response(JSON.stringify({ errore: { codice: 'limite_wallet', massimo: 2 } }), { status: 409 }));
    await expect(aggiungiWalletSolaLettura('evm', '0xabc', null)).rejects.toMatchObject({ codice: 'limite_wallet' });
  });

  it('movimenti con periodo e carte dell\'utente', async () => {
    const chiamate = simula((url) =>
      url.startsWith('/api/dati/movimenti')
        ? [{ id: 1, chain: 'solana', tx: 't', indice_evento: 0, data: '2026-11-01T00:00:00Z', wallet: 'w', piattaforma: 'collector_crypt', tipo: 'acquisto_pack', importo_micro: 25_000_000, token: 'USDC', stimato: false }]
        : [carta],
    );
    const movimenti = await leggiMovimenti('2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z');
    expect(movimenti[0]).toMatchObject({ importoMicro: 25_000_000, indiceEvento: 0 });
    expect(await carteDellUtente()).toHaveLength(1);
    await leggiMovimenti();
    expect(chiamate.map((c) => c.url)).toEqual([
      '/api/dati/movimenti?dal=2026-01-01T00%3A00%3A00Z&al=2027-01-01T00%3A00%3A00Z',
      '/api/dati/carte',
      '/api/dati/movimenti',
    ]);
  });

  it('limiti: elenco, creazione, modifica, eliminazione con i nomi dei campi dell\'API', async () => {
    const id = '00000000-0000-4000-8000-000000000002';
    const chiamate = simula((_url, metodo) =>
      metodo === 'GET' ? [{ id, periodo: 'mese', piattaforma: null, importo_eur: 50, canale: 'email', attivo: true }] : metodo === 'POST' ? { id } : undefined,
    );
    expect((await elencaLimiti())[0]).toMatchObject({ id, importoEur: 50 });
    const d = { periodo: 'mese', piattaforma: null, importoEur: 50, canale: 'email', attivo: true } as const;
    await creaLimite(d);
    await aggiornaLimite(id, { ...d, importoEur: 60 });
    await eliminaLimite(id);
    expect(chiamate.slice(1)).toEqual([
      { metodo: 'POST', url: '/api/dati/limiti', corpo: d },
      { metodo: 'PUT', url: `/api/dati/limiti/${id}`, corpo: { ...d, importoEur: 60 } },
      { metodo: 'DELETE', url: `/api/dati/limiti/${id}`, corpo: undefined },
    ]);
  });

  it('preferenze e iscrizioni push (endpoint sempre nel corpo, mai nell\'URL)', async () => {
    const chiamate = simula((url, metodo) => (url.endsWith('/preferenze') && metodo !== 'DELETE' ? { lingua: 'en', consenso_email: true, consenso_push: false } : undefined));
    expect(await leggiPreferenze()).toEqual({ lingua: 'en', consensoEmail: true, consensoPush: false });
    await salvaPreferenze({ lingua: 'it', consensoEmail: false, consensoPush: true });
    await salvaIscrizionePush({ endpoint: 'https://push.example/abc', p256dh: 'chiave', auth: 'segreto' });
    await rimuoviIscrizionePush('https://push.example/abc');
    expect(chiamate.slice(1)).toEqual([
      { metodo: 'PUT', url: '/api/dati/preferenze', corpo: { lingua: 'it', consensoEmail: false, consensoPush: true } },
      { metodo: 'PUT', url: '/api/dati/iscrizioni-push', corpo: { endpoint: 'https://push.example/abc', p256dh: 'chiave', auth: 'segreto' } },
      { metodo: 'DELETE', url: '/api/dati/iscrizioni-push', corpo: { endpoint: 'https://push.example/abc' } },
    ]);
  });

  it('senza preferenze salvate valgono quelle predefinite', async () => {
    simula(() => null);
    expect(await leggiPreferenze()).toEqual({ lingua: 'it', consensoEmail: false, consensoPush: false });
  });
});
