/**
 * Codifica e decodifica ABI minime per log ed eth_call: topic degli eventi, selettori,
 * parole da 32 byte, stringhe e array di indirizzi. Topic e selettori si calcolano sempre
 * dalla firma con keccak256, mai scritti a mano.
 */
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

const PAROLA = 64; // caratteri esadecimali in 32 byte

function senzaPrefisso(hex: string): string {
  return hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
}

export function topicEvento(firma: string): string {
  return `0x${bytesToHex(keccak_256(utf8ToBytes(firma)))}`;
}

export function selettore(firma: string): string {
  return topicEvento(firma).slice(0, 10);
}

/** Argomento ABI di un indirizzo (32 byte, senza 0x). */
export function argomentoIndirizzo(indirizzo: string): string {
  const corpo = senzaPrefisso(indirizzo).toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(corpo)) throw new RangeError('Indirizzo EVM non valido');
  return corpo.padStart(PAROLA, '0');
}

export function topicIndirizzo(indirizzo: string): string {
  return `0x${argomentoIndirizzo(indirizzo)}`;
}

export function indirizzoDaTopic(topic: string): string {
  const corpo = senzaPrefisso(topic).toLowerCase().padStart(PAROLA, '0');
  return `0x${corpo.slice(-40)}`;
}

export function codificaUint256(valore: bigint): string {
  if (valore < 0n) throw new RangeError('uint256 negativo');
  return valore.toString(16).padStart(PAROLA, '0');
}

/** Divide i dati di un log in parole da 32 byte interpretate come uint256. */
export function decodificaParole(dati: string): bigint[] {
  const corpo = senzaPrefisso(dati);
  const parole: bigint[] = [];
  for (let i = 0; i + PAROLA <= corpo.length; i += PAROLA) parole.push(BigInt(`0x${corpo.slice(i, i + PAROLA)}`));
  return parole;
}

export function parolaComeIndirizzo(parola: bigint): string {
  return `0x${parola.toString(16).padStart(40, '0').slice(-40)}`;
}

function parolaA(corpo: string, indiceByte: number): bigint {
  const inizio = indiceByte * 2;
  if (inizio + PAROLA > corpo.length) throw new RangeError('Dati ABI troncati');
  return BigInt(`0x${corpo.slice(inizio, inizio + PAROLA)}`);
}

function numeroSicuro(v: bigint): number {
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Valore ABI troppo grande');
  return Number(v);
}

/** Decodifica `bytes` dinamici il cui offset si trova nella parola di posizione `posizione`. */
export function decodificaBytes(dati: string, posizione = 0): Uint8Array {
  const corpo = senzaPrefisso(dati);
  const offset = numeroSicuro(parolaA(corpo, posizione * 32));
  const lunghezza = numeroSicuro(parolaA(corpo, offset));
  const inizio = (offset + 32) * 2;
  const fine = inizio + lunghezza * 2;
  if (fine > corpo.length) throw new RangeError('Dati ABI troncati');
  return hexToBytes(corpo.slice(inizio, fine));
}

export function decodificaStringa(dati: string, posizione = 0): string {
  return new TextDecoder().decode(decodificaBytes(dati, posizione));
}

export function decodificaArrayIndirizzi(dati: string, posizione = 0): string[] {
  const corpo = senzaPrefisso(dati);
  const offset = numeroSicuro(parolaA(corpo, posizione * 32));
  const lunghezza = numeroSicuro(parolaA(corpo, offset));
  const risultato: string[] = [];
  for (let i = 0; i < lunghezza; i++) risultato.push(parolaComeIndirizzo(parolaA(corpo, offset + 32 * (i + 1))));
  return risultato;
}
