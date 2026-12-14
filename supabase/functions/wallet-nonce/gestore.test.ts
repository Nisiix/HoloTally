import { describe, expect, it } from 'vitest';
import { creaGestoreWalletNonce, type NonceDaSalvare } from './gestore.ts';
import { APP_URL, BASE, UTENTE_A, autenticaFinta, contatoreInMemoria, leggi, richiesta } from '../_shared/per-i-test.ts';

const ORA = new Date('2026-12-14T10:00:00.000Z');
const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const SOL = 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3';

function prepara(o: { appUrl?: string } = { appUrl: APP_URL }) {
  const appUrl = o.appUrl;
  const salvati: NonceDaSalvare[] = [];
  const contatore = contatoreInMemoria();
  const gestore = creaGestoreWalletNonce({
    ...BASE,
    autentica: autenticaFinta,
    appUrl,
    contatore,
    repo: { creaNonce: async (n) => { salvati.push(n); return '11111111-1111-4111-8111-111111111111'; } },
    ora: () => ORA,
    nonce: () => 'abcdef0123456789',
  });
  return { gestore, salvati, contatore };
}

describe('POST wallet-nonce', () => {
  it('crea il messaggio da firmare per un indirizzo EVM, normalizzato, con scadenza a 10 minuti', async () => {
    const { gestore, salvati } = prepara();
    const { stato, corpo } = await leggi(await gestore(richiesta('POST', { indirizzo: ` ${EVM} ` }, { token: 'tok-a' })));
    expect(stato).toBe(200);
    expect(corpo.nonceId).toBe('11111111-1111-4111-8111-111111111111');
    expect(corpo.famiglia).toBe('evm');
    expect(corpo.messaggio).toContain('holotally.app vuole verificare');
    expect(corpo.messaggio).toContain(`Indirizzo: ${EVM.toLowerCase()}`);
    expect(corpo.messaggio).toContain('Nonce: abcdef0123456789');
    expect(corpo.messaggio).toContain('Scade: 2026-12-14T10:10:00.000Z');
    expect(salvati).toEqual([{
      utente: UTENTE_A, famiglia: 'evm', indirizzo: EVM.toLowerCase(), messaggio: corpo.messaggio, scade: '2026-12-14T10:10:00.000Z',
    }]);
  });
  it('riconosce gli indirizzi Solana', async () => {
    const { gestore } = prepara();
    const { corpo } = await leggi(await gestore(richiesta('POST', { indirizzo: SOL }, { token: 'tok-a' })));
    expect(corpo.famiglia).toBe('solana');
    expect(corpo.messaggio).toContain(`Indirizzo: ${SOL}`);
  });
  it('senza accesso: non_autenticato', async () => {
    const { gestore, salvati } = prepara();
    const { stato, corpo } = await leggi(await gestore(richiesta('POST', { indirizzo: SOL })));
    expect(stato).toBe(401);
    expect(corpo.errore.codice).toBe('non_autenticato');
    expect(salvati).toHaveLength(0);
  });
  it('indirizzo non valido o checksum EVM sbagliato: input_non_valido', async () => {
    const { gestore } = prepara();
    for (const indirizzo of ['ciao', '0x123', EVM.replace('a', 'A'), 123, '']) {
      const { stato, corpo } = await leggi(await gestore(richiesta('POST', { indirizzo }, { token: 'tok-a' })));
      expect(stato).toBe(400);
      expect(corpo.errore.codice).toBe('input_non_valido');
    }
  });
  it('senza APP_URL: servizio_non_configurato', async () => {
    const { gestore } = prepara({});
    const { corpo } = await leggi(await gestore(richiesta('POST', { indirizzo: SOL }, { token: 'tok-a' })));
    expect(corpo.errore.codice).toBe('servizio_non_configurato');
  });
  it("limita le richieste di nonce per utente (20 all'ora)", async () => {
    const { gestore } = prepara();
    for (let i = 0; i < 20; i++) expect((await gestore(richiesta('POST', { indirizzo: SOL }, { token: 'tok-a' }))).status).toBe(200);
    const { corpo } = await leggi(await gestore(richiesta('POST', { indirizzo: SOL }, { token: 'tok-a' })));
    expect(corpo.errore.codice).toBe('troppe_richieste');
  });
});
