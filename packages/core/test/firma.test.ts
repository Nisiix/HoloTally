import { describe, expect, it } from 'vitest';
import { ed25519 } from '@noble/curves/ed25519.js';
import { base58 } from '@scure/base';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import {
  creaMessaggioFirma,
  recuperaFirmatarioEvm,
  verificaFirma,
  verificaFirmaEvm,
  verificaFirmaSolana,
} from '../src/index.ts';

// Vettore pubblico della documentazione di web3.js (accounts.sign).
const EVM_INDIRIZZO = '0x2c7536E3605D9C16a7a3D7b1898e529396a65c23';
const EVM_FIRMA =
  '0xb91467e570a6466aa9e9876cbcd013baba02900b8979d43fe208a4a4f339f5fd6007e74cd82e037b800186422fc2da167c747ef045e5d18a5f5d4300f8e1a0291c';

describe('firma Ethereum (EIP-191)', () => {
  it('recupera il firmatario di un vettore noto', () => {
    expect(recuperaFirmatarioEvm('Some data', EVM_FIRMA)).toBe(EVM_INDIRIZZO.toLowerCase());
  });
  it('accetta la firma con indirizzo in checksum o minuscolo', () => {
    expect(verificaFirmaEvm('Some data', EVM_FIRMA, EVM_INDIRIZZO)).toBe(true);
    expect(verificaFirmaEvm('Some data', EVM_FIRMA, EVM_INDIRIZZO.toLowerCase())).toBe(true);
  });
  it('rifiuta un messaggio diverso', () => {
    expect(verificaFirmaEvm('Altri dati', EVM_FIRMA, EVM_INDIRIZZO)).toBe(false);
  });
  it('rifiuta firme malformate senza lanciare eccezioni', () => {
    expect(recuperaFirmatarioEvm('Some data', '0x1234')).toBeNull();
    expect(recuperaFirmatarioEvm('Some data', 'non-esadecimale')).toBeNull();
    const vSbagliato = EVM_FIRMA.slice(0, -2) + '05';
    expect(recuperaFirmatarioEvm('Some data', vSbagliato)).toBeNull();
  });
});

describe('firma Solana (ed25519)', () => {
  const segreta = ed25519.utils.randomSecretKey();
  const pubblica = base58.encode(ed25519.getPublicKey(segreta));
  const messaggio = 'messaggio di prova';
  const firma = base58.encode(ed25519.sign(utf8ToBytes(messaggio), segreta));

  it('verifica una firma valida', () => {
    expect(verificaFirmaSolana(messaggio, firma, pubblica)).toBe(true);
    expect(verificaFirma('solana', messaggio, firma, pubblica)).toBe(true);
  });
  it('rifiuta un altro indirizzo o un altro messaggio', () => {
    const altra = base58.encode(ed25519.getPublicKey(ed25519.utils.randomSecretKey()));
    expect(verificaFirmaSolana(messaggio, firma, altra)).toBe(false);
    expect(verificaFirmaSolana('altro', firma, pubblica)).toBe(false);
  });
  it('rifiuta input non validi senza eccezioni', () => {
    expect(verificaFirmaSolana(messaggio, '0OIl', pubblica)).toBe(false);
    expect(verificaFirmaSolana(messaggio, firma, 'corto')).toBe(false);
  });
});

describe('messaggio da firmare', () => {
  it('contiene indirizzo, nonce, scadenza e la rassicurazione sui fondi', () => {
    const m = creaMessaggioFirma({
      dominio: 'holotally.app',
      indirizzo: 'ABC',
      famiglia: 'evm',
      nonce: 'n0nce',
      emesso: '2026-12-14T10:00:00.000Z',
      scade: '2026-12-14T10:10:00.000Z',
    });
    expect(m).toContain('Indirizzo: ABC');
    expect(m).toContain('Nonce: n0nce');
    expect(m).toContain('Scade: 2026-12-14T10:10:00.000Z');
    expect(m).toContain('non dà accesso ai tuoi fondi');
  });
});
