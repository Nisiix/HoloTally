/** Primitive crittografiche con WebCrypto (disponibile nel Worker e in Node). */

const codificatore = new TextEncoder();

export function inEsadecimale(byte: ArrayBuffer | Uint8Array): string {
  return Array.from(byte instanceof Uint8Array ? byte : new Uint8Array(byte), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacSha256Hex(chiave: string, dato: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', codificatore.encode(chiave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return inEsadecimale(await crypto.subtle.sign('HMAC', k, codificatore.encode(dato)));
}

/** Confronto di due stringhe senza uscire al primo carattere diverso (contro gli attacchi a tempo). */
export function ugualiTempoCostante(a: string, b: string): boolean {
  const x = codificatore.encode(a);
  const y = codificatore.encode(b);
  const n = Math.max(x.length, y.length);
  let diversi = x.length ^ y.length;
  for (let i = 0; i < n; i++) diversi |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diversi === 0;
}

/** Stringa casuale esadecimale (per i nonce). */
export function casualeEsadecimale(byte = 16): string {
  return inEsadecimale(crypto.getRandomValues(new Uint8Array(byte)));
}
