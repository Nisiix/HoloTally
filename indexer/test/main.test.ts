import { describe, expect, it } from 'vitest';
import { eseguiLavoro, LAVORI } from '../src/main.ts';
import { chiamaAvvisi } from '../src/lavori/avvisi.ts';

describe('avvio dei lavori', () => {
  it('elenca i lavori disponibili', () => {
    expect(Object.keys(LAVORI).sort()).toEqual(['cambi', 'carte', 'controllo', 'indicizza', 'regole']);
  });

  it('rifiuta un lavoro sconosciuto con codice 2', async () => {
    const righe: string[] = [];
    await expect(eseguiLavoro('altro', { env: {}, scrivi: (r) => righe.push(r) })).resolves.toBe(2);
    expect(righe[0]).toContain('lavoro_sconosciuto');
  });

  it('fallisce con codice 1 e un log chiaro se manca la configurazione', async () => {
    const righe: string[] = [];
    await expect(eseguiLavoro('cambi', { env: {}, scrivi: (r) => righe.push(r) })).resolves.toBe(1);
    const riga = JSON.parse(righe.at(-1)!) as Record<string, string>;
    expect(riga).toMatchObject({ livello: 'error', lavoro: 'cambi', evento: 'lavoro_fallito', errore: 'ErroreConfigurazione' });
    expect(riga.messaggio).toContain('HOLOTALLY_API_URL');
    expect(riga.messaggio).toContain('INDICIZZATORE_TOKEN');
  });
});

describe('chiamata agli avvisi del Worker', () => {
  const accesso = { apiUrl: 'https://holotally.prova.workers.dev', token: 'token' };

  it('fa una POST all\'API interna con il token dell\'indicizzatore', async () => {
    const chiamate: Array<{ url: string; init: RequestInit }> = [];
    const f = (async (u: string | URL | Request, init?: RequestInit) => {
      chiamate.push({ url: String(u), init: init! });
      return Response.json({ limiti: 0, avvisati: 0, senzaConsenso: 0, errori: 0 });
    }) as typeof fetch;
    await chiamaAvvisi(accesso, f);
    expect(chiamate).toHaveLength(1);
    expect(chiamate[0]!.url).toBe('https://holotally.prova.workers.dev/api/interno/indicizzatore/avvisi');
    expect(chiamate[0]!.init.method).toBe('POST');
    expect(chiamate[0]!.init.body).toBe('{}');
    expect(new Headers(chiamate[0]!.init.headers).get('authorization')).toBe('Bearer token');
  });

  it('un errore HTTP viene propagato (e registrato da chi chiama), senza ripetere la POST', async () => {
    let n = 0;
    const f = (async () => { n++; return new Response('', { status: 500 }); }) as typeof fetch;
    await expect(chiamaAvvisi(accesso, f)).rejects.toThrow('HTTP 500');
    expect(n).toBe(1);
  });
});
