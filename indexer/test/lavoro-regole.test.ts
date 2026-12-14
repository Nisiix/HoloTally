import { describe, expect, it } from 'vitest';
import { consentitoDaRobots } from '../src/regole/robots.ts';
import { parserGenerico } from '../src/regole/parser.ts';
import { leggiRegole } from '../src/lavori/regole.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { creaLog } from '../src/log.ts';
import { senzaAttesa } from './aiuti.ts';

const silenzioso = creaLog('regole', { scrivi: () => {} });

describe('robots.txt', () => {
  const robots = [
    'User-agent: *', 'Disallow: /privato', 'Allow: /privato/pubblico', '',
    'User-agent: AltroBot', 'Disallow: /',
  ].join('\n');

  it('applica il gruppo * con la regola più lunga', () => {
    expect(consentitoDaRobots(robots, 'HoloTallyBot/0.1', '/packs/base')).toBe(true);
    expect(consentitoDaRobots(robots, 'HoloTallyBot/0.1', '/privato/x')).toBe(false);
    expect(consentitoDaRobots(robots, 'HoloTallyBot/0.1', '/privato/pubblico/x')).toBe(true);
  });

  it('preferisce il gruppo specifico del bot', () => {
    const specifico = `${robots}\n\nUser-agent: HoloTallyBot\nDisallow: /packs`;
    expect(consentitoDaRobots(specifico, 'HoloTallyBot/0.1', '/packs/base')).toBe(false);
    expect(consentitoDaRobots(specifico, 'HoloTallyBot/0.1', '/privato')).toBe(true);
  });

  it('gestisce Disallow vuoto e i caratteri jolly', () => {
    expect(consentitoDaRobots('User-agent: *\nDisallow:', 'HoloTallyBot', '/x')).toBe(true);
    expect(consentitoDaRobots('User-agent: *\nDisallow: /*.json$', 'HoloTallyBot', '/a/b.json')).toBe(false);
    expect(consentitoDaRobots('User-agent: *\nDisallow: /*.json$', 'HoloTallyBot', '/a/b.json?x')).toBe(true);
  });
});

describe('parser generico', () => {
  it('estrae titolo, prezzo e la parte significativa senza script e stili', () => {
    const html = `<html><head><title>Pack Base</title><style>.x{}</style></head>
      <body><nav>menu</nav><main><h1>Pack Base</h1><p>Prezzo: $25.00</p><script>var t=Date.now()</script></main></body></html>`;
    const r = parserGenerico.estrai(html);
    expect(r.nome).toBe('Pack Base');
    expect(r.prezzoMicro).toBe(25_000_000);
    expect(r.parteSignificativa).toBe('Pack Base Prezzo: $25.00');
  });

  it('senza prezzo riconoscibile restituisce null', () => {
    expect(parserGenerico.estrai('<body><h1>Pack</h1></body>').prezzoMicro).toBeNull();
  });
});

describe('lavoro regole', () => {
  const ORA = new Date('2026-12-14T05:00:00Z');

  function web(pagine: Record<string, string | number>) {
    const chieste: Array<{ url: string; ua: string | null }> = [];
    const f = (async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      chieste.push({ url, ua: new Headers(init?.headers).get('user-agent') });
      const v = pagine[url];
      if (v === undefined) return new Response('', { status: 404 });
      if (typeof v === 'number') return new Response('', { status: v });
      return new Response(v);
    }) as typeof fetch;
    return { fetch: f, chieste };
  }

  function repoConSorgenti() {
    const repo = new RepositoryMemoria();
    repo.sorgenti = [
      { url: 'https://piattaforma.test/packs/base', piattaforma: 'courtyard', packSlug: 'base', ultimaLettura: null, attiva: true },
      { url: 'https://piattaforma.test/privato/x', piattaforma: 'courtyard', packSlug: 'x', ultimaLettura: null, attiva: true },
      { url: 'https://piattaforma.test/packs/spento', piattaforma: 'courtyard', packSlug: 'spento', ultimaLettura: null, attiva: false },
    ];
    return repo;
  }

  it('legge solo le sorgenti attive permesse da robots.txt e salva una versione nuova solo se l\'hash cambia', async () => {
    const repo = repoConSorgenti();
    const pagine: Record<string, string> = {
      'https://piattaforma.test/robots.txt': 'User-agent: *\nDisallow: /privato',
      'https://piattaforma.test/packs/base': '<title>Base</title><main>Prezzo $25</main>',
    };
    const w = web(pagine);
    const opzioni = { repo, log: silenzioso, fetch: w.fetch, attendi: senzaAttesa };
    const r1 = await leggiRegole({ ...opzioni, ora: () => ORA });
    expect(r1).toEqual({ lette: 1, nuoveVersioni: 1, bloccate: 1, errori: 0, saltate: 0 });
    expect(repo.regole[0]).toMatchObject({ piattaforma: 'courtyard', packSlug: 'base', nome: 'Base', prezzoMicro: 25_000_000 });
    expect(repo.regole[0]!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(w.chieste.every((c) => c.ua === 'HoloTallyBot/0.1')).toBe(true);
    expect(w.chieste.some((c) => c.url.includes('/privato/x') || c.url.includes('spento'))).toBe(false);

    // Il giorno dopo, pagina uguale: nessuna nuova versione. Poi la pagina cambia: nuova versione.
    const domani = new Date(ORA.getTime() + 86_400_000);
    await leggiRegole({ ...opzioni, ora: () => domani });
    expect(repo.regole).toHaveLength(1);
    pagine['https://piattaforma.test/packs/base'] = '<title>Base</title><main>Prezzo $30</main>';
    await leggiRegole({ ...opzioni, ora: () => new Date(domani.getTime() + 86_400_000) });
    expect(repo.regole).toHaveLength(2);
  });

  it('frequenza bassa: non rilegge una pagina letta da meno di 20 ore', async () => {
    const repo = repoConSorgenti();
    repo.sorgenti[0]!.ultimaLettura = new Date(ORA.getTime() - 3_600_000).toISOString();
    repo.sorgenti[1]!.attiva = false;
    const w = web({});
    const r = await leggiRegole({ repo, log: silenzioso, fetch: w.fetch, attendi: senzaAttesa, ora: () => ORA });
    expect(r.saltate).toBe(1);
    expect(w.chieste).toHaveLength(0);
  });

  it('se robots.txt non è leggibile (errore diverso da 404) non legge la pagina', async () => {
    const repo = repoConSorgenti();
    repo.sorgenti[1]!.attiva = false;
    const w = web({ 'https://piattaforma.test/robots.txt': 403 });
    const r = await leggiRegole({ repo, log: silenzioso, fetch: w.fetch, attendi: senzaAttesa, ora: () => ORA });
    expect(r.bloccate).toBe(1);
    expect(w.chieste).toHaveLength(1);
  });
});
