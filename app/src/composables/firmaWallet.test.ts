import { describe, expect, it, vi } from 'vitest';
import { collegaConEthereum, collegaConPhantom, testoInHex, trovaEthereum, trovaPhantom } from './firmaWallet.ts';
import { codificaBase58 } from '../servizi/base58.ts';
import { base64UrlAByte } from './push.ts';

/** Simula le funzioni del Worker; `invoke(nome, { body })` registra ogni chiamata per le verifiche. */
function clientFunzioni() {
  const invoke = vi.fn((_nome: string, _opzioni: { body: Record<string, unknown> }) => undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const nome = url.replace('/api/funzioni/', '');
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      invoke(nome, { body });
      const json = (stato: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status: stato });
      if (nome === 'wallet-nonce') return json(200, { nonceId: 'n1', famiglia: body.famiglia, messaggio: 'HoloTally vuole verificare che questo wallet è tuo.' });
      if (nome === 'wallet-verifica') {
        return json(200, { wallet: { id: 'w1', famiglia: 'evm', indirizzo: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', stato: 'verificato' } });
      }
      return json(404, { errore: { codice: 'non_trovato' } });
    }),
  );
  return invoke;
}

describe('codifiche', () => {
  it('base58 come Bitcoin e Solana', () => {
    expect(codificaBase58(new TextEncoder().encode('Hello World!'))).toBe('2NEpo7TZRRrLZSi2U');
    expect(codificaBase58(Uint8Array.from([0, 0, 0, 1]))).toBe('1112');
    expect(codificaBase58(new Uint8Array())).toBe('');
  });

  it('testo in esadecimale per personal_sign', () => {
    expect(testoInHex('Ciao')).toBe('0x4369616f');
  });

  it('chiave VAPID base64url in byte', () => {
    expect([...base64UrlAByte('AQID_w')]).toEqual([1, 2, 3, 255]);
  });
});

describe('collegamento verificato', () => {
  it('trova i provider nella finestra', () => {
    const phantom = { isPhantom: true, connect: vi.fn(), signMessage: vi.fn() };
    expect(trovaPhantom({ phantom: { solana: phantom } })).toBe(phantom);
    expect(trovaPhantom({ solana: phantom })).toBe(phantom);
    expect(trovaPhantom({})).toBeNull();
    expect(trovaEthereum({})).toBeNull();
  });

  it('senza wallet nel browser risponde wallet_assente', async () => {
    await expect(collegaConPhantom(null, {})).rejects.toMatchObject({ codice: 'wallet_assente' });
    await expect(collegaConEthereum(null, {})).rejects.toMatchObject({ codice: 'wallet_assente' });
  });

  it('Ethereum: chiede il nonce, firma con personal_sign e invia la firma alla verifica', async () => {
    const invoke = clientFunzioni();
    const richieste: { method: string; params?: unknown[] }[] = [];
    const ethereum = {
      request: async (r: { method: string; params?: unknown[] }) => {
        richieste.push(r);
        return r.method === 'eth_requestAccounts' ? ['0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359'] : '0xfirma';
      },
    };
    const wallet = await collegaConEthereum('Courtyard', { ethereum });
    const indirizzo = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359';
    expect(wallet).toMatchObject({ stato: 'verificato', indirizzo });
    expect(invoke).toHaveBeenCalledWith('wallet-nonce', expect.objectContaining({ body: { famiglia: 'evm', indirizzo } }));
    expect(richieste[1]).toEqual({ method: 'personal_sign', params: [testoInHex('HoloTally vuole verificare che questo wallet è tuo.'), indirizzo] });
    expect(invoke).toHaveBeenLastCalledWith('wallet-verifica', expect.objectContaining({ body: { nonceId: 'n1', firma: '0xfirma', etichetta: 'Courtyard' } }));
  });

  it('Phantom: firma i byte del messaggio e invia la firma in base58', async () => {
    const invoke = clientFunzioni();
    const phantom = {
      connect: async () => ({ publicKey: { toString: () => 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' } }),
      signMessage: vi.fn(async () => ({ signature: Uint8Array.from([0, 0, 0, 1]) })),
    };
    await collegaConPhantom(null, { phantom: { solana: phantom } });
    const [byte, codifica] = phantom.signMessage.mock.calls[0] as unknown as [Uint8Array, string];
    expect(new TextDecoder().decode(byte)).toBe('HoloTally vuole verificare che questo wallet è tuo.');
    expect(codifica).toBe('utf8');
    expect(invoke).toHaveBeenCalledWith('wallet-nonce', expect.objectContaining({ body: { famiglia: 'solana', indirizzo: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' } }));
    expect(invoke).toHaveBeenLastCalledWith('wallet-verifica', expect.objectContaining({ body: { nonceId: 'n1', firma: '1112', etichetta: null } }));
  });

  it('se l\'utente rifiuta la firma non collega nulla', async () => {
    const invoke = clientFunzioni();
    const ethereum = {
      request: async (r: { method: string }) => {
        if (r.method === 'eth_requestAccounts') return ['0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'];
        throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
      },
    };
    await expect(collegaConEthereum(null, { ethereum })).rejects.toMatchObject({ codice: 'firma_rifiutata' });
    expect(invoke).not.toHaveBeenCalledWith('wallet-verifica', expect.anything());
  });
});
