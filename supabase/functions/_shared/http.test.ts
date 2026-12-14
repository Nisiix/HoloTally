import { describe, expect, it } from 'vitest';
import { ErroreApi, STATO_HTTP, gestisci, rispostaErrore } from './http.ts';
import { creaLog } from './log.ts';

const righe: string[] = [];
const opz = {
  metodi: ['POST'] as const,
  cors: { appUrl: 'https://holotally.app', sviluppo: false },
  log: creaLog('prova', (r) => righe.push(r)),
};
const richiesta = (metodo = 'POST') => new Request('https://f.example/prova', { method: metodo, headers: { Origin: 'https://holotally.app' } });

describe('risposte uniformi', () => {
  it('risponde 200 in JSON con CORS', async () => {
    const r = await gestisci(opz, async () => ({ ok: true }))(richiesta());
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('application/json');
    expect(r.headers.get('access-control-allow-origin')).toBe('https://holotally.app');
    expect(await r.json()).toEqual({ ok: true });
  });
  it('risponde alla richiesta preliminare OPTIONS senza eseguire la logica', async () => {
    let eseguito = false;
    const r = await gestisci(opz, async () => { eseguito = true; return {}; })(richiesta('OPTIONS'));
    expect(r.status).toBe(204);
    expect(eseguito).toBe(false);
    expect(r.headers.get('access-control-allow-methods')).toContain('POST');
  });
  it('rifiuta i metodi non previsti con 405', async () => {
    const r = await gestisci(opz, async () => ({}))(richiesta('GET'));
    expect(r.status).toBe(405);
    expect(await r.json()).toEqual({ errore: { codice: 'input_non_valido' } });
  });
  it('trasforma ErroreApi nel codice e nello stato previsti', async () => {
    const r = await gestisci(opz, async () => { throw new ErroreApi('limite_wallet', 'Hai già 2 wallet'); })(richiesta());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ errore: { codice: 'limite_wallet', messaggio: 'Hai già 2 wallet' } });
  });
  it('nasconde i dettagli degli errori imprevisti e li registra senza il messaggio', async () => {
    righe.length = 0;
    const r = await gestisci(opz, async () => { throw new Error('dettaglio interno 0xabc'); })(richiesta());
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ errore: { codice: 'errore_interno' } });
    expect(righe.join('\n')).not.toContain('0xabc');
    expect(righe.join('\n')).toContain('errore_interno');
  });
  it('ha uno stato HTTP per ogni codice del contratto', () => {
    expect(STATO_HTTP).toEqual({
      non_autenticato: 401, input_non_valido: 400, limite_wallet: 409, firma_non_valida: 400, nonce_scaduto: 410,
      troppe_richieste: 429, servizio_non_configurato: 503, pro_non_attivo: 403, non_trovato: 404, errore_interno: 500,
    });
  });
  it('rispostaErrore omette il messaggio se assente', async () => {
    const r = rispostaErrore('non_trovato');
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ errore: { codice: 'non_trovato' } });
  });
});
