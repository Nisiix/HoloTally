import { describe, expect, it } from 'vitest';
import { eChiaveServizio, tokenBearer, utenteRichiesto } from './auth.ts';

const conAuth = (valore?: string) => new Request('https://f.example', { headers: valore ? { Authorization: valore } : {} });

describe('autenticazione', () => {
  it('estrae il token Bearer', () => {
    expect(tokenBearer(conAuth('Bearer abc.def'))).toBe('abc.def');
    expect(tokenBearer(conAuth('bearer abc'))).toBe('abc');
    expect(tokenBearer(conAuth('Basic abc'))).toBeNull();
    expect(tokenBearer(conAuth())).toBeNull();
  });
  it("restituisce l'utente verificato", async () => {
    const u = await utenteRichiesto(conAuth('Bearer t'), async (t) => (t === 't' ? { id: 'u1', email: null } : null));
    expect(u.id).toBe('u1');
  });
  it('senza token o con token non valido: non_autenticato', async () => {
    await expect(utenteRichiesto(conAuth(), async () => ({ id: 'u', email: null }))).rejects.toMatchObject({ codice: 'non_autenticato' });
    await expect(utenteRichiesto(conAuth('Bearer x'), async () => null)).rejects.toMatchObject({ codice: 'non_autenticato' });
  });
  it('se la verifica fallisce per un errore: non_autenticato, senza propagare il dettaglio', async () => {
    await expect(utenteRichiesto(conAuth('Bearer x'), async () => { throw new Error('rete'); })).rejects.toMatchObject({ codice: 'non_autenticato' });
  });
  it('riconosce la chiave service role', () => {
    expect(eChiaveServizio(conAuth('Bearer segreta'), 'segreta')).toBe(true);
    expect(eChiaveServizio(conAuth('Bearer altra'), 'segreta')).toBe(false);
    expect(eChiaveServizio(conAuth(), 'segreta')).toBe(false);
    expect(eChiaveServizio(conAuth('Bearer '), '')).toBe(false);
  });
});
