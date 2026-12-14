/**
 * Chiavi VAPID: le variabili d'ambiente usano il formato di web-push (base64url: pubblica non compressa
 * di 65 byte, privata di 32 byte); le librerie basate su WebCrypto le vogliono in JWK.
 */

export function inBase64Url(byte: Uint8Array): string {
  let binario = '';
  for (const b of byte) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function daBase64Url(testo: string): Uint8Array {
  const b64 = testo.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

export interface ChiaviVapidJwk {
  publicKey: JsonWebKey;
  privateKey: JsonWebKey;
}

export function chiaviVapidJwk(pubblica: string, privata: string): ChiaviVapidJwk {
  const p = daBase64Url(pubblica);
  const d = daBase64Url(privata);
  if (p.length !== 65 || p[0] !== 4 || d.length !== 32) throw new RangeError('Chiavi VAPID non valide');
  const x = inBase64Url(p.slice(1, 33));
  const y = inBase64Url(p.slice(33, 65));
  return {
    publicKey: { kty: 'EC', crv: 'P-256', x, y, ext: true },
    privateKey: { kty: 'EC', crv: 'P-256', x, y, d: inBase64Url(d), ext: true },
  };
}
