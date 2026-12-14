import { describe, expect, it } from 'vitest';
import { creaLog, ripulisciTesto } from '../src/log.ts';

function registra() {
  const righe: Record<string, unknown>[] = [];
  return { righe, scrivi: (r: string) => righe.push(JSON.parse(r) as Record<string, unknown>) };
}

describe('log strutturato', () => {
  it('scrive una riga JSON con livello, lavoro, evento e campi', () => {
    const r = registra();
    const log = creaLog('indicizza', { scrivi: r.scrivi, ora: () => new Date('2026-12-14T10:00:00Z') });
    log.info('fine', { wallet: 3, movimenti: 12, durataMs: 40 });
    expect(r.righe[0]).toEqual({
      livello: 'info', lavoro: 'indicizza', evento: 'fine', ora: '2026-12-14T10:00:00.000Z',
      wallet: 3, movimenti: 12, durataMs: 40,
    });
  });

  it('non scrive mai indirizzi, email, URL, firme o hash di transazione', () => {
    const testo = ripulisciTesto(
      'errore per 0xAbC0000000000000000000000000000000000001 e GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3 ' +
      'mario.rossi@esempio.it https://nodo.test/v2/chiave tx 0x' + 'a'.repeat(64),
    );
    expect(testo).not.toMatch(/0xabc|Gacha|mario|chiave|aaaaaaaa/i);
    expect(testo).toContain('[indirizzo]');
    expect(testo).toContain('[email]');
    expect(testo).toContain('[url]');
  });

  it('scarta i campi che sembrano importi e ripulisce i testi', () => {
    const r = registra();
    const log = creaLog('indicizza', { scrivi: r.scrivi });
    log.warn('x', { importoMicro: 5, totaleUsd: 3, nota: 'wallet 0x0000000000000000000000000000000000000001' });
    expect(r.righe[0]).not.toHaveProperty('importoMicro');
    expect(r.righe[0]).not.toHaveProperty('totaleUsd');
    expect(r.righe[0]!.nota).toBe('wallet [indirizzo]');
  });

  it('registra gli errori con nome e messaggio ripulito, senza stack', () => {
    const r = registra();
    const log = creaLog('cambi', { scrivi: r.scrivi });
    log.errore('fallito', new Error('timeout su https://api.test/x'));
    expect(r.righe[0]).toMatchObject({ livello: 'error', errore: 'Error', messaggio: 'timeout su [url]' });
  });
});
