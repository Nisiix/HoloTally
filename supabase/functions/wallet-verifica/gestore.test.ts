import { beforeEach, describe, expect, it } from 'vitest';
import { ed25519 } from '@noble/curves/ed25519.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { base58 } from '@scure/base';
import { creaGestoreWalletVerifica, type NonceSalvato, type RepoVerifica, type WalletDaSalvare } from './gestore.ts';
import { ErroreApi } from '../_shared/http.ts';
import { BASE, UTENTE_A, UTENTE_B, autenticaFinta, leggi, richiesta } from '../_shared/per-i-test.ts';

const ORA = new Date('2026-12-14T10:05:00.000Z');
const NONCE_ID = '11111111-1111-4111-8111-111111111111';
const segreta = ed25519.utils.randomSecretKey();
const INDIRIZZO = base58.encode(ed25519.getPublicKey(segreta));
const MESSAGGIO = `holotally.app vuole verificare che questo wallet è tuo.\nIndirizzo: ${INDIRIZZO}`;
const firma = (m = MESSAGGIO) => base58.encode(ed25519.sign(utf8ToBytes(m), segreta));

let nonce: NonceSalvato | null;
let salvati: WalletDaSalvare[];
let usati: string[];
let erroreSalvataggio: Error | null;

const repo: RepoVerifica = {
  leggiNonce: async (id) => (nonce && nonce.id === id ? { ...nonce } : null),
  segnaUsato: async (id) => {
    if (!nonce || nonce.id !== id || nonce.usatoIl) return false;
    nonce.usatoIl = ORA.toISOString();
    usati.push(id);
    return true;
  },
  salvaVerificato: async (w) => {
    if (erroreSalvataggio) throw erroreSalvataggio;
    salvati.push(w);
    return { id: 'w1', famiglia: w.famiglia, indirizzo: w.indirizzo, etichetta: w.etichetta, stato: 'verificato' };
  },
};

const gestore = creaGestoreWalletVerifica({ ...BASE, autentica: autenticaFinta, repo, ora: () => ORA });
const invia = (corpo: unknown, token = 'tok-a') => gestore(richiesta('POST', corpo, { token })).then(leggi);

beforeEach(() => {
  nonce = { id: NONCE_ID, utente: UTENTE_A, famiglia: 'solana', indirizzo: INDIRIZZO, messaggio: MESSAGGIO, scade: '2026-12-14T10:10:00.000Z', usatoIl: null };
  salvati = [];
  usati = [];
  erroreSalvataggio = null;
});

describe('POST wallet-verifica', () => {
  it('con una firma valida segna il nonce come usato e salva il wallet verificato', async () => {
    const { stato, corpo } = await invia({ nonceId: NONCE_ID, firma: firma(), etichetta: '  Principale ' });
    expect(stato).toBe(200);
    expect(corpo).toEqual({ wallet: { id: 'w1', famiglia: 'solana', indirizzo: INDIRIZZO, etichetta: 'Principale', stato: 'verificato' } });
    expect(usati).toEqual([NONCE_ID]);
    expect(salvati).toEqual([{ utente: UTENTE_A, famiglia: 'solana', indirizzo: INDIRIZZO, etichetta: 'Principale' }]);
  });
  it("l'etichetta è facoltativa", async () => {
    const { corpo } = await invia({ nonceId: NONCE_ID, firma: firma() });
    expect(corpo.wallet.etichetta).toBeNull();
  });
  it('firma di un altro messaggio: firma_non_valida, il nonce resta utilizzabile', async () => {
    const { stato, corpo } = await invia({ nonceId: NONCE_ID, firma: firma('altro') });
    expect(stato).toBe(400);
    expect(corpo.errore.codice).toBe('firma_non_valida');
    expect(usati).toEqual([]);
    expect(salvati).toEqual([]);
  });
  it("nonce di un altro utente o inesistente: non_trovato", async () => {
    expect((await invia({ nonceId: NONCE_ID, firma: firma() }, 'tok-b')).corpo.errore.codice).toBe('non_trovato');
    expect((await invia({ nonceId: '22222222-2222-4222-8222-222222222222', firma: firma() })).corpo.errore.codice).toBe('non_trovato');
    expect(UTENTE_B).not.toBe(UTENTE_A);
  });
  it('nonce scaduto o già usato: nonce_scaduto', async () => {
    nonce!.scade = '2026-12-14T10:04:59.000Z';
    const scaduto = await invia({ nonceId: NONCE_ID, firma: firma() });
    expect(scaduto.stato).toBe(410);
    expect(scaduto.corpo.errore.codice).toBe('nonce_scaduto');
    nonce!.scade = '2026-12-14T10:10:00.000Z';
    nonce!.usatoIl = '2026-12-14T10:01:00.000Z';
    expect((await invia({ nonceId: NONCE_ID, firma: firma() })).corpo.errore.codice).toBe('nonce_scaduto');
  });
  it('se due richieste usano lo stesso nonce, solo la prima salva il wallet', async () => {
    const [a, b] = await Promise.all([invia({ nonceId: NONCE_ID, firma: firma() }), invia({ nonceId: NONCE_ID, firma: firma() })]);
    expect([a.stato, b.stato].sort()).toEqual([200, 410]);
    expect(salvati).toHaveLength(1);
  });
  it('oltre il numero di wallet del piano: limite_wallet', async () => {
    erroreSalvataggio = new ErroreApi('limite_wallet');
    const { stato, corpo } = await invia({ nonceId: NONCE_ID, firma: firma() });
    expect(stato).toBe(409);
    expect(corpo.errore.codice).toBe('limite_wallet');
  });
  it('input non validi: input_non_valido', async () => {
    for (const c of [{}, { nonceId: 'x', firma: firma() }, { nonceId: NONCE_ID }, { nonceId: NONCE_ID, firma: 'a b' }, { nonceId: NONCE_ID, firma: firma(), etichetta: 'x'.repeat(41) }]) {
      expect((await invia(c)).corpo.errore.codice).toBe('input_non_valido');
    }
  });
  it('senza accesso: non_autenticato', async () => {
    const r = await leggi(await gestore(richiesta('POST', { nonceId: NONCE_ID, firma: firma() })));
    expect(r.corpo.errore.codice).toBe('non_autenticato');
  });
});
