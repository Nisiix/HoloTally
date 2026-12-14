import { describe, expect, it } from 'vitest';
import { leggiImporto, validaCodice, validaEmail, validaIndirizzo } from './validazione.ts';

const SOLANA = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const EVM_CHECKSUM = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';

describe('validaIndirizzo', () => {
  it('riconosce un indirizzo Solana e lo lascia invariato', () => {
    expect(validaIndirizzo(`  ${SOLANA} `)).toEqual({ ok: true, famiglia: 'solana', indirizzo: SOLANA });
  });

  it('riconosce un indirizzo EVM e lo salva in minuscolo', () => {
    expect(validaIndirizzo(EVM_CHECKSUM)).toEqual({ ok: true, famiglia: 'evm', indirizzo: EVM_CHECKSUM.toLowerCase() });
    expect(validaIndirizzo(EVM_CHECKSUM.toLowerCase())).toMatchObject({ ok: true, famiglia: 'evm' });
  });

  it('segnala un checksum EIP-55 sbagliato', () => {
    const sbagliato = EVM_CHECKSUM.replace('cEF', 'CeF');
    expect(validaIndirizzo(sbagliato)).toEqual({ ok: false, errore: 'indirizzoChecksum' });
  });

  it('rifiuta vuoti, testo e frasi di recupero', () => {
    expect(validaIndirizzo('   ')).toEqual({ ok: false, errore: 'indirizzoVuoto' });
    expect(validaIndirizzo('0x1234')).toEqual({ ok: false, errore: 'indirizzoNonValido' });
    expect(validaIndirizzo('abandon ability able about above absent absorb abstract absurd abuse access accident')).toEqual({
      ok: false,
      errore: 'indirizzoNonValido',
    });
  });
});

describe('altri campi', () => {
  it('email', () => {
    expect(validaEmail('anna@example.com')).toBe(true);
    expect(validaEmail('anna@example')).toBe(false);
    expect(validaEmail('anna.example.com')).toBe(false);
  });

  it('codice di 6 cifre', () => {
    expect(validaCodice('123456')).toBe(true);
    expect(validaCodice('12345')).toBe(false);
    expect(validaCodice('12a456')).toBe(false);
  });

  it('importo con virgola o punto, solo positivo', () => {
    expect(leggiImporto('300')).toBe(300);
    expect(leggiImporto('12,50')).toBe(12.5);
    expect(leggiImporto('0')).toBeNull();
    expect(leggiImporto('-5')).toBeNull();
    expect(leggiImporto('abc')).toBeNull();
  });
});
