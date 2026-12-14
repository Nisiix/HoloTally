/**
 * Messaggio da firmare per collegare un wallet verificato e verifica della firma.
 * Solana: ed25519 sui byte UTF-8 del messaggio. Ethereum: EIP-191 (personal_sign).
 * La firma di un messaggio non autorizza transazioni né dà accesso ai fondi.
 */
import { ed25519 } from '@noble/curves/ed25519.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base58 } from '@scure/base';
import type { FamigliaIndirizzo } from './tipi.ts';
import { normalizzaIndirizzo } from './indirizzi.ts';

export interface DatiMessaggio {
  dominio: string;
  indirizzo: string;
  famiglia: FamigliaIndirizzo;
  nonce: string;
  emesso: string; // ISO
  scade: string; // ISO
}

export function creaMessaggioFirma(d: DatiMessaggio): string {
  return [
    `${d.dominio} vuole verificare che questo wallet è tuo.`,
    'Firmare non costa nulla, non invia transazioni e non dà accesso ai tuoi fondi.',
    '',
    `Indirizzo: ${d.indirizzo}`,
    `Rete: ${d.famiglia === 'solana' ? 'Solana' : 'Ethereum (Polygon, Base)'}`,
    `Nonce: ${d.nonce}`,
    `Emesso: ${d.emesso}`,
    `Scade: ${d.scade}`,
  ].join('\n');
}

export function verificaFirmaSolana(messaggio: string, firmaBase58: string, indirizzo: string): boolean {
  try {
    const firma = base58.decode(firmaBase58);
    const chiave = base58.decode(indirizzo);
    if (firma.length !== 64 || chiave.length !== 32) return false;
    return ed25519.verify(firma, utf8ToBytes(messaggio), chiave);
  } catch {
    return false;
  }
}

export function hashMessaggioEip191(messaggio: string): Uint8Array {
  const corpo = utf8ToBytes(messaggio);
  const prefisso = utf8ToBytes(`\x19Ethereum Signed Message:\n${corpo.length}`);
  return keccak_256(concatBytes(prefisso, corpo));
}

/** Ricava l'indirizzo che ha firmato (minuscolo) oppure null se la firma non è valida. */
export function recuperaFirmatarioEvm(messaggio: string, firmaHex: string): string | null {
  try {
    const byte = hexToBytes(firmaHex.replace(/^0x/, ''));
    if (byte.length !== 65) return null;
    const v = byte[64]!;
    const recupero = v >= 27 ? v - 27 : v;
    if (recupero !== 0 && recupero !== 1) return null;
    // Formato "recovered" di noble: byte di recupero seguito da r e s.
    const firma = concatBytes(Uint8Array.of(recupero), byte.slice(0, 64));
    const pubblica = secp256k1.recoverPublicKey(firma, hashMessaggioEip191(messaggio), { prehash: false });
    const nonCompressa = secp256k1.Point.fromBytes(pubblica).toBytes(false);
    return `0x${bytesToHex(keccak_256(nonCompressa.slice(1)).slice(-20))}`;
  } catch {
    return null;
  }
}

export function verificaFirmaEvm(messaggio: string, firmaHex: string, indirizzo: string): boolean {
  const firmatario = recuperaFirmatarioEvm(messaggio, firmaHex);
  return firmatario !== null && firmatario === normalizzaIndirizzo(indirizzo);
}

export function verificaFirma(famiglia: FamigliaIndirizzo, messaggio: string, firma: string, indirizzo: string): boolean {
  return famiglia === 'solana'
    ? verificaFirmaSolana(messaggio, firma, indirizzo)
    : verificaFirmaEvm(messaggio, firma, indirizzo);
}
