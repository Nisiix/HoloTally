import { describe, expect, it } from 'vitest';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import {
  argomentoIndirizzo, codificaUint256, decodificaArrayIndirizzi, decodificaParole, decodificaStringa,
  indirizzoDaTopic, selettore, topicEvento, topicIndirizzo,
} from '../src/rpc/abi.ts';

const k = (s: string) => `0x${bytesToHex(keccak_256(utf8ToBytes(s)))}`;

describe('ABI minimo', () => {
  it('calcola il topic di un evento dalla firma', () => {
    expect(topicEvento('Transfer(address,address,uint256)')).toBe(
      '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
    );
    expect(topicEvento('Paid(address,address,uint256,string)')).toBe(k('Paid(address,address,uint256,string)'));
  });

  it('calcola il selettore di una funzione', () => {
    expect(selettore('tokenURI(uint256)')).toBe('0xc87b56dd');
  });

  it('converte indirizzi da e verso topic, sempre in minuscolo', () => {
    const t = topicIndirizzo('0xABCDEFabcdef0000000000000000000000000001');
    expect(t).toBe('0x000000000000000000000000abcdefabcdef0000000000000000000000000001');
    expect(indirizzoDaTopic(t)).toBe('0xabcdefabcdef0000000000000000000000000001');
    expect(argomentoIndirizzo('0xAb00000000000000000000000000000000000001')).toHaveLength(64);
  });

  it('codifica uint256 e divide i dati in parole da 32 byte', () => {
    expect(codificaUint256(255n)).toBe('0'.repeat(62) + 'ff');
    const parole = decodificaParole('0x' + codificaUint256(1n) + codificaUint256(2n));
    expect(parole).toEqual([1n, 2n]);
  });

  it('decodifica una stringa dinamica restituita da eth_call', () => {
    const testo = 'ipfs://abc';
    const hex = Buffer.from(testo).toString('hex').padEnd(64, '0');
    const dati = '0x' + codificaUint256(32n) + codificaUint256(BigInt(testo.length)) + hex;
    expect(decodificaStringa(dati)).toBe(testo);
    expect(decodificaStringa(dati, 0)).toBe(testo);
  });

  it('decodifica un array di indirizzi (address[])', () => {
    const a = '0x1111111111111111111111111111111111111111';
    const b = '0x2222222222222222222222222222222222222222';
    const dati = '0x' + codificaUint256(32n) + codificaUint256(2n) + argomentoIndirizzo(a) + argomentoIndirizzo(b);
    expect(decodificaArrayIndirizzi(dati)).toEqual([a, b]);
    expect(decodificaArrayIndirizzi('0x' + codificaUint256(32n) + codificaUint256(0n))).toEqual([]);
  });

  it('rifiuta dati troncati', () => {
    expect(() => decodificaStringa('0x' + codificaUint256(32n))).toThrow();
  });
});
