import { describe, expect, it } from 'vitest';
import { chiaviVapidJwk, daBase64Url, inBase64Url } from './vapid.ts';

describe('chiavi VAPID', () => {
  it('base64url andata e ritorno', () => {
    const b = new Uint8Array([0, 251, 255, 62, 63]);
    expect(inBase64Url(b)).toBe('APv_Pj8');
    expect(daBase64Url('APv_Pj8')).toEqual(b);
  });
  it('converte le chiavi di web-push (base64url) in JWK utilizzabili da WebCrypto', async () => {
    const coppia = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pubblica = inBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', coppia.publicKey)));
    const privataJwk = await crypto.subtle.exportKey('jwk', coppia.privateKey);
    const jwk = chiaviVapidJwk(pubblica, privataJwk.d!);
    expect(jwk.publicKey).toMatchObject({ kty: 'EC', crv: 'P-256', x: privataJwk.x, y: privataJwk.y });
    expect(jwk.privateKey).toMatchObject({ kty: 'EC', crv: 'P-256', x: privataJwk.x, y: privataJwk.y, d: privataJwk.d });
    const alg = { name: 'ECDSA', namedCurve: 'P-256' };
    const priv = await crypto.subtle.importKey('jwk', jwk.privateKey, alg, false, ['sign']);
    const pub = await crypto.subtle.importKey('jwk', jwk.publicKey, alg, false, ['verify']);
    const dato = new TextEncoder().encode('prova');
    const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, dato);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, firma, dato)).toBe(true);
  });
  it('rifiuta chiavi di lunghezza sbagliata', () => {
    expect(() => chiaviVapidJwk('AAAA', 'AAAA')).toThrow();
  });
});
