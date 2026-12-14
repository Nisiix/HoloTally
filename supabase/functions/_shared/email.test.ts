import { describe, expect, it } from 'vitest';
import { creaMittenteResend } from './email.ts';

describe('invio email con Resend', () => {
  it("chiama l'API REST con mittente, destinatario, oggetto, testo, HTML e idempotenza", async () => {
    let visto: { url: string; init: RequestInit } | null = null;
    const mittente = creaMittenteResend({
      chiave: 're_x',
      mittente: 'HoloTally <avvisi@holotally.app>',
      fetch: async (url, init) => { visto = { url: String(url), init: init! }; return Response.json({ id: 'm1' }); },
    });
    await mittente.invia({ a: 'utente@esempio.it', oggetto: 'Ogg', testo: 'T', html: '<p>T</p>', idempotenza: 'k1' });
    expect(visto!.url).toBe('https://api.resend.com/emails');
    const h = new Headers(visto!.init.headers);
    expect(h.get('authorization')).toBe('Bearer re_x');
    expect(h.get('idempotency-key')).toBe('k1');
    expect(JSON.parse(String(visto!.init.body))).toEqual({
      from: 'HoloTally <avvisi@holotally.app>', to: ['utente@esempio.it'], subject: 'Ogg', text: 'T', html: '<p>T</p>',
    });
  });
  it('una risposta di errore genera un errore senza il destinatario nel messaggio', async () => {
    const mittente = creaMittenteResend({ chiave: 'k', mittente: 'm', fetch: async () => new Response('no', { status: 422 }) });
    const e = await mittente.invia({ a: 'utente@esempio.it', oggetto: 'o', testo: 't', html: 'h' }).catch((x: Error) => x);
    expect(e).toBeInstanceOf(Error);
    expect(String((e as Error).message)).toContain('422');
    expect(String((e as Error).message)).not.toContain('utente@esempio.it');
  });
});
