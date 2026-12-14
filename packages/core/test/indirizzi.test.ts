import { describe, expect, it } from 'vitest';
import { checksumEvm, eIndirizzoEvm, eIndirizzoSolana, famigliaIndirizzo, normalizzaIndirizzo } from '../src/index.ts';

describe('indirizzi', () => {
  it('calcola il checksum EIP-55 dei vettori ufficiali', () => {
    for (const a of ['0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359']) {
      expect(checksumEvm(a.toLowerCase())).toBe(a);
    }
  });
  it('accetta EVM minuscolo, maiuscolo o con checksum corretto; rifiuta checksum errato', () => {
    expect(eIndirizzoEvm('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed')).toBe(true);
    expect(eIndirizzoEvm('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe(true);
    expect(eIndirizzoEvm('0x5AAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe(false);
    expect(eIndirizzoEvm('0x123')).toBe(false);
  });
  it('accetta indirizzi Solana di 32 byte', () => {
    expect(eIndirizzoSolana('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).toBe(true);
    expect(eIndirizzoSolana('0OIl')).toBe(false);
    expect(eIndirizzoSolana('')).toBe(false);
  });
  it('riconosce la famiglia e normalizza', () => {
    expect(famigliaIndirizzo(' 0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed ')).toBe('evm');
    expect(famigliaIndirizzo('GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3')).toBe('solana');
    expect(famigliaIndirizzo('ciao')).toBeNull();
    expect(normalizzaIndirizzo('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed');
    expect(normalizzaIndirizzo(' GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3 ')).toBe('GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3');
  });
});
