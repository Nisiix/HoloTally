/** Router minimo, risposte d'errore e intestazioni di sicurezza dell'API. */
import { describe, expect, it } from 'vitest';
import { ErroreApi } from '../../supabase/functions/_shared/http.ts';
import { LOG_MUTO } from '../../supabase/functions/_shared/log.ts';
import { ErroreDati } from '../src/dati/index.ts';
import { INTESTAZIONI_SICUREZZA, json, rispostaDaErrore, Router } from '../src/http.ts';
import { corpo, creaBanco } from './api.ts';

describe('router', () => {
  const r = new Router<null>()
    .get('/api/cose', () => json({ elenco: true }))
    .get('/api/cose/:id', ({ parametri }) => json({ id: parametri.id }))
    .delete('/api/cose/:id', () => new Response(null, { status: 204 }));

  it('trova i percorsi fissi e con parametri decodificati', async () => {
    expect(await corpo(await r.gestisci(new Request('https://x/api/cose'), null) as Response)).toEqual({ elenco: true });
    expect(await corpo(await r.gestisci(new Request('https://x/api/cose/a%20b'), null) as Response)).toEqual({ id: 'a b' });
  });

  it('metodo non previsto: 405 con Allow e codice input_non_valido', async () => {
    const risposta = (await r.gestisci(new Request('https://x/api/cose/1', { method: 'POST' }), null))!;
    expect(risposta.status).toBe(405);
    expect(risposta.headers.get('Allow')).toBe('GET, DELETE');
    expect(await corpo(risposta)).toEqual({ errore: { codice: 'input_non_valido' } });
  });

  it('percorso sconosciuto: null, e un parametro mal codificato non corrisponde', async () => {
    expect(await r.gestisci(new Request('https://x/api/altro'), null)).toBeNull();
    expect(await r.gestisci(new Request('https://x/api/cose/%E0%A4%A'), null)).toBeNull();
  });

  it('HEAD usa la rotta GET', async () => {
    expect((await r.gestisci(new Request('https://x/api/cose', { method: 'HEAD' }), null))!.status).toBe(200);
  });
});

describe('traduzione degli errori', () => {
  it('ErroreApi e ErroreDati mantengono codice e stato', async () => {
    const a = rispostaDaErrore(new ErroreApi('troppe_richieste', 'Riprova.'), LOG_MUTO);
    expect(a.status).toBe(429);
    expect(await corpo(a)).toEqual({ errore: { codice: 'troppe_richieste', messaggio: 'Riprova.' } });
    const b = rispostaDaErrore(new ErroreDati('limite_wallet', { massimo: 2 }), LOG_MUTO);
    expect(b.status).toBe(409);
    expect(await corpo(b)).toEqual({ errore: { codice: 'limite_wallet', massimo: 2 } });
    expect(rispostaDaErrore(new ErroreDati('limite_solo_pro'), LOG_MUTO).status).toBe(403);
    expect(rispostaDaErrore(new ErroreDati('prova_gia_usata'), LOG_MUTO).status).toBe(409);
    expect(rispostaDaErrore(new ErroreDati('wallet_duplicato'), LOG_MUTO).status).toBe(409);
    expect(rispostaDaErrore(new ErroreDati('numero_limiti'), LOG_MUTO).status).toBe(409);
  });

  it('un errore imprevisto diventa errore_interno senza dettagli, e nel log va solo il tipo', async () => {
    const righe: string[] = [];
    const log = { ...LOG_MUTO, errore: (evento: string, campi?: object) => righe.push(JSON.stringify({ evento, ...campi })) };
    const r = rispostaDaErrore(new TypeError('dato personale mario@esempio.it'), log);
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('mario');
    expect(righe.join()).not.toContain('mario');
    expect(righe.join()).toContain('TypeError');
  });
});

describe('Worker', () => {
  it('percorso API sconosciuto: 404 non_trovato con le intestazioni di sicurezza', async () => {
    const b = creaBanco();
    const r = await b.richiesta('GET', '/api/inesistente');
    expect(r.status).toBe(404);
    expect(await corpo(r)).toEqual({ errore: { codice: 'non_trovato' } });
    for (const [nome, valore] of Object.entries(INTESTAZIONI_SICUREZZA)) expect(r.headers.get(nome)).toBe(valore);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });

  it('fuori da /api passa al sito statico', async () => {
    const b = creaBanco();
    b.env.ASSETS = { fetch: async () => new Response('<html>', { status: 200 }) } as unknown as Fetcher;
    const r = await b.worker.fetch(new Request('https://holotally.esempio.dev/app/wallet'), b.env);
    expect(await r.text()).toBe('<html>');
  });

  it('scritture da un\'altra origine: 403 prima di toccare i dati', async () => {
    const b = creaBanco();
    const { cookie } = await b.accedi('a@esempio.it');
    const r = await b.richiesta('POST', '/api/dati/wallet', {
      cookie,
      corpo: { indirizzo: 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3' },
      intestazioni: { Origin: 'https://malevolo.esempio' },
    });
    expect(r.status).toBe(403);
    expect(await b.db.prepare('select count(*) as n from wallet_utente').first<number>('n')).toBe(0);
    // Le letture e le chiamate tra server (senza Origin) non sono toccate.
    expect((await b.richiesta('GET', '/api/dati/wallet', { cookie, intestazioni: { Origin: 'https://malevolo.esempio' } })).status).toBe(200);
  });

  it('corpo dichiarato oltre 1,1 MB: 400 senza leggerlo', async () => {
    const b = creaBanco();
    const r = await b.richiesta('POST', '/api/funzioni/anteprima', { corpo: '{}', intestazioni: { 'Content-Length': '5000000' } });
    expect(r.status).toBe(400);
    expect(await corpo(r)).toEqual({ errore: { codice: 'input_non_valido', messaggio: 'Richiesta troppo grande.' } });
  });

  it('il log della richiesta non contiene il percorso completo', async () => {
    const b = creaBanco();
    await b.richiesta('GET', '/api/dati/certificati/12345678/carte');
    const riga = b.log.find((l) => l.includes('"richiesta"'))!;
    expect(riga).toContain('"area":"api/dati"');
    expect(riga).not.toContain('12345678');
  });
});
