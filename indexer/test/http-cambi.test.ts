import { describe, expect, it } from 'vitest';
import { ErroreHttp, scarica, USER_AGENT } from '../src/http.ts';
import { aggiornaCambi } from '../src/lavori/cambi.ts';
import { RepositoryMemoria } from '../src/repository/memoria.ts';
import { creaLog } from '../src/log.ts';
import { senzaAttesa } from './aiuti.ts';

const silenzioso = creaLog('test', { scrivi: () => {} });

function fintoWeb(risposte: Record<string, () => Response>) {
  const chieste: Array<{ url: string; ua: string | null }> = [];
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    chieste.push({ url, ua: new Headers(init?.headers).get('user-agent') });
    const chiave = Object.keys(risposte).find((k) => url.startsWith(k));
    if (!chiave) return new Response('non trovato', { status: 404 });
    return risposte[chiave]!();
  }) as typeof fetch;
  return { fetch: f, chieste };
}

describe('scarica', () => {
  it('usa uno User-Agent generico, ritenta i 5xx e restituisce JSON', async () => {
    let n = 0;
    const web = fintoWeb({ 'https://api.test/': () => (++n === 1 ? new Response('', { status: 502 }) : Response.json({ ok: 1 })) });
    await expect(scarica('https://api.test/x', { fetch: web.fetch, attendi: senzaAttesa })).resolves.toEqual({ ok: 1 });
    expect(web.chieste[0]!.ua).toBe(USER_AGENT);
    expect(USER_AGENT).toBe('HoloTallyBot/0.1');
  });

  it('non ritenta un 404 e non mostra l\'URL nell\'errore', async () => {
    const web = fintoWeb({});
    const e = await scarica('https://api.test/segreto', { fetch: web.fetch, attendi: senzaAttesa }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreHttp);
    expect((e as ErroreHttp).stato).toBe(404);
    expect((e as Error).message).not.toContain('segreto');
    expect(web.chieste).toHaveLength(1);
  });
});

describe('lavoro cambi', () => {
  const ORA = new Date('2026-12-14T18:00:00Z');

  it('primo avvio: recupera la serie storica dalla data iniziale', async () => {
    const web = fintoWeb({
      'https://api.frankfurter.dev/v1/2026-12-01..2026-12-14': () => Response.json({
        amount: 1, base: 'USD', start_date: '2026-12-01', end_date: '2026-12-12',
        rates: { '2026-12-01': { EUR: 0.95 }, '2026-12-02': { EUR: 0.951234 } },
      }),
    });
    const repo = new RepositoryMemoria();
    const r = await aggiornaCambi({ repo, fetch: web.fetch, log: silenzioso, ora: () => ORA, inizioStorico: '2026-12-01', attendi: senzaAttesa });
    expect(r.salvati).toBe(2);
    expect(web.chieste[0]!.url).toBe('https://api.frankfurter.dev/v1/2026-12-01..2026-12-14?base=USD&symbols=EUR');
    expect(repo.cambi).toContainEqual({ giorno: '2026-12-02', eurPerUsd: 0.951234, fonte: 'BCE via Frankfurter' });
  });

  it('aggiornamento giornaliero: usa l\'ultimo cambio pubblicato ed è idempotente', async () => {
    const web = fintoWeb({
      'https://api.frankfurter.dev/v1/latest': () => Response.json({ amount: 1, base: 'USD', date: '2026-12-14', rates: { EUR: 0.96 } }),
    });
    const repo = new RepositoryMemoria();
    repo.cambi = [{ giorno: '2026-12-13', eurPerUsd: 0.95, fonte: 'BCE via Frankfurter' }];
    await aggiornaCambi({ repo, fetch: web.fetch, log: silenzioso, ora: () => ORA, attendi: senzaAttesa });
    await aggiornaCambi({ repo, fetch: web.fetch, log: silenzioso, ora: () => ORA, attendi: senzaAttesa });
    expect(web.chieste[0]!.url).toBe('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR');
    expect(repo.cambi).toHaveLength(2);
  });

  it('scarta valori assurdi invece di salvarli', async () => {
    const web = fintoWeb({
      'https://api.frankfurter.dev/v1/latest': () => Response.json({ base: 'USD', date: '2026-12-14', rates: { EUR: -1 } }),
    });
    const repo = new RepositoryMemoria();
    repo.cambi = [{ giorno: '2026-12-13', eurPerUsd: 0.95, fonte: 'x' }];
    await expect(aggiornaCambi({ repo, fetch: web.fetch, log: silenzioso, ora: () => ORA, attendi: senzaAttesa })).rejects.toThrow();
    expect(repo.cambi).toHaveLength(1);
  });
});
