/** Validazione e normalizzazione degli indirizzi dei wallet. */
import { base58 } from '@scure/base';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { FamigliaIndirizzo } from './tipi.ts';

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function eIndirizzoSolana(indirizzo: string): boolean {
  if (!BASE58_RE.test(indirizzo)) return false;
  try {
    return base58.decode(indirizzo).length === 32;
  } catch {
    return false;
  }
}

/** Indirizzo EVM valido. Se contiene maiuscole e minuscole, il checksum EIP-55 deve essere corretto. */
export function eIndirizzoEvm(indirizzo: string): boolean {
  if (!EVM_RE.test(indirizzo)) return false;
  const corpo = indirizzo.slice(2);
  const tuttoUguale = corpo === corpo.toLowerCase() || corpo === corpo.toUpperCase();
  return tuttoUguale || checksumEvm(indirizzo) === indirizzo;
}

export function checksumEvm(indirizzo: string): string {
  const minuscolo = indirizzo.toLowerCase().replace(/^0x/, '');
  const hash = bytesToHex(keccak_256(utf8ToBytes(minuscolo)));
  let risultato = '0x';
  for (let i = 0; i < minuscolo.length; i++) {
    const c = minuscolo[i]!;
    risultato += parseInt(hash[i]!, 16) >= 8 ? c.toUpperCase() : c;
  }
  return risultato;
}

/** Riconosce la famiglia di un indirizzo, o null se non è valido. */
export function famigliaIndirizzo(indirizzo: string): FamigliaIndirizzo | null {
  const pulito = indirizzo.trim();
  if (eIndirizzoEvm(pulito)) return 'evm';
  if (eIndirizzoSolana(pulito)) return 'solana';
  return null;
}

/** Forma canonica salvata nel database: EVM in minuscolo, Solana invariato. */
export function normalizzaIndirizzo(indirizzo: string): string {
  const pulito = indirizzo.trim();
  return EVM_RE.test(pulito) ? pulito.toLowerCase() : pulito;
}
