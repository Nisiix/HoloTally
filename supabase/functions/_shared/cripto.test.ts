import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { hmacSha256Hex, ugualiTempoCostante } from './cripto.ts';

describe('cripto', () => {
  it('HMAC-SHA256 in esadecimale come node:crypto', async () => {
    const atteso = createHmac('sha256', 'sale').update('1.2.3.4').digest('hex');
    expect(await hmacSha256Hex('sale', '1.2.3.4')).toBe(atteso);
  });
  it('confronto a tempo costante', () => {
    expect(ugualiTempoCostante('abc', 'abc')).toBe(true);
    expect(ugualiTempoCostante('abc', 'abd')).toBe(false);
    expect(ugualiTempoCostante('abc', 'abcd')).toBe(false);
    expect(ugualiTempoCostante('', '')).toBe(true);
  });
});
