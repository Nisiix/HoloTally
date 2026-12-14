/**
 * Collegamento verificato di un wallet: il wallet firma un messaggio con nonce emesso dal
 * backend (Edge Function `wallet-nonce`), che poi controlla la firma (`wallet-verifica`).
 * Firmare un messaggio non invia transazioni e non dà accesso ai fondi.
 */
import { normalizzaIndirizzo, type FamigliaIndirizzo } from '@holotally/core';
import { codificaBase58 } from '../servizi/base58.ts';
import { ErroreServizio } from '../servizi/errori.ts';
import { chiediNonce, verificaFirma } from '../servizi/api.ts';
import type { WalletUtente } from '../servizi/modelli.ts';

export interface ProviderPhantom {
  isPhantom?: boolean;
  connect(): Promise<{ publicKey: { toString(): string } }>;
  signMessage(messaggio: Uint8Array, codifica?: 'utf8'): Promise<{ signature: Uint8Array }>;
}

export interface ProviderEip1193 {
  request(argomenti: { method: string; params?: unknown[] }): Promise<unknown>;
}

interface FinestraConWallet {
  phantom?: { solana?: ProviderPhantom };
  solana?: ProviderPhantom;
  ethereum?: ProviderEip1193;
}

export function trovaPhantom(w: unknown = globalThis): ProviderPhantom | null {
  const f = w as FinestraConWallet;
  return f.phantom?.solana ?? (f.solana?.isPhantom ? f.solana : null);
}

export function trovaEthereum(w: unknown = globalThis): ProviderEip1193 | null {
  return (w as FinestraConWallet).ethereum ?? null;
}

export function testoInHex(testo: string): string {
  return `0x${[...new TextEncoder().encode(testo)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** L'utente ha chiuso o rifiutato la richiesta nel wallet (codice EIP-1193 4001). */
function eRifiuto(e: unknown): boolean {
  const codice = (e as { code?: unknown })?.code;
  const messaggio = String((e as { message?: unknown })?.message ?? '');
  return codice === 4001 || codice === 'ACTION_REJECTED' || /reject|denied|cancel/i.test(messaggio);
}

async function conRifiuto<T>(azione: () => Promise<T>): Promise<T> {
  try {
    return await azione();
  } catch (e) {
    if (e instanceof ErroreServizio) throw e;
    if (eRifiuto(e)) throw new ErroreServizio('firma_rifiutata');
    throw new ErroreServizio('firma_non_valida');
  }
}

async function collega(
  famiglia: FamigliaIndirizzo,
  ottieniIndirizzo: () => Promise<string>,
  firma: (messaggio: string, indirizzo: string) => Promise<string>,
  etichetta: string | null,
): Promise<WalletUtente | null> {
  const indirizzo = normalizzaIndirizzo(await conRifiuto(ottieniIndirizzo));
  const nonce = await chiediNonce(famiglia, indirizzo);
  const firmata = await conRifiuto(() => firma(nonce.messaggio, indirizzo));
  return verificaFirma(nonce, firmata, etichetta);
}

export async function collegaConPhantom(etichetta: string | null, w: unknown = globalThis): Promise<WalletUtente | null> {
  const provider = trovaPhantom(w);
  if (!provider) throw new ErroreServizio('wallet_assente');
  return collega(
    'solana',
    async () => (await provider.connect()).publicKey.toString(),
    async (messaggio) => {
      const { signature } = await provider.signMessage(new TextEncoder().encode(messaggio), 'utf8');
      return codificaBase58(signature);
    },
    etichetta,
  );
}

export async function collegaConEthereum(etichetta: string | null, w: unknown = globalThis): Promise<WalletUtente | null> {
  const provider = trovaEthereum(w);
  if (!provider) throw new ErroreServizio('wallet_assente');
  return collega(
    'evm',
    async () => {
      const account = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
      if (!account[0]) throw new ErroreServizio('wallet_assente');
      return account[0];
    },
    async (messaggio, indirizzo) =>
      String(await provider.request({ method: 'personal_sign', params: [testoInHex(messaggio), indirizzo] })),
    etichetta,
  );
}
