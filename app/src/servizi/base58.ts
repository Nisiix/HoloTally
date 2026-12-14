/** Codifica base58 (alfabeto Bitcoin), usata per inviare le firme Solana come stringa. */
const ALFABETO = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function codificaBase58(byte: Uint8Array): string {
  let zeri = 0;
  while (zeri < byte.length && byte[zeri] === 0) zeri++;
  const cifre: number[] = [];
  for (let i = zeri; i < byte.length; i++) {
    let riporto = byte[i]!;
    for (let j = 0; j < cifre.length; j++) {
      riporto += cifre[j]! << 8;
      cifre[j] = riporto % 58;
      riporto = Math.floor(riporto / 58);
    }
    while (riporto > 0) {
      cifre.push(riporto % 58);
      riporto = Math.floor(riporto / 58);
    }
  }
  return '1'.repeat(zeri) + cifre.reverse().map((c) => ALFABETO[c]).join('');
}
