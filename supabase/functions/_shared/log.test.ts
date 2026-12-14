import { describe, expect, it } from 'vitest';
import { creaLog } from './log.ts';

function registra() {
  const righe: Record<string, unknown>[] = [];
  return { righe, log: creaLog('prova', (r) => righe.push(JSON.parse(r))) };
}

describe('log strutturati', () => {
  it('scrivono una riga JSON con livello, funzione ed evento', () => {
    const { righe, log } = registra();
    log.info('richiesta', { stato: 200, durataMs: 12 });
    expect(righe[0]).toMatchObject({ livello: 'info', funzione: 'prova', evento: 'richiesta', stato: 200, durataMs: 12 });
    expect(typeof righe[0]!.ora).toBe('string');
  });
  it('scartano i campi che possono contenere dati personali o segreti', () => {
    const { righe, log } = registra();
    log.errore('fallito', {
      indirizzo: '0xabc', email: 'a@b.it', importoEur: 10, wallet: 'x', firma: 'y', token: 'z', ip: '1.2.3.4', endpoint: 'https://p', codice: 'ok',
    });
    expect(righe[0]).toEqual(expect.objectContaining({ livello: 'errore', codice: 'ok' }));
    for (const k of ['indirizzo', 'email', 'importoEur', 'wallet', 'firma', 'token', 'ip', 'endpoint']) expect(righe[0]).not.toHaveProperty(k);
  });
  it('accorciano i testi lunghi', () => {
    const { righe, log } = registra();
    log.avviso('lungo', { dettaglio: 'x'.repeat(1000) });
    expect((righe[0]!.dettaglio as string).length).toBeLessThanOrEqual(200);
  });
});
