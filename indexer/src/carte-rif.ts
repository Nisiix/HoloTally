/**
 * Riferimento testuale di una carta nei movimenti (`Movimento.cartaRif`):
 * EVM "contratto:tokenId" (contratto minuscolo), Solana il mint dell'NFT.
 * Nel database diventa la coppia (contratto, token_id) della tabella `carte`.
 */
import type { Chain } from '@holotally/core';

export function rifCartaEvm(contratto: string, tokenId: bigint | string): string {
  return `${contratto.toLowerCase()}:${tokenId.toString()}`;
}

/** Solana: un mint per carta, quindi token_id convenzionale "0". */
export const TOKEN_ID_SOLANA = '0';

export function separaRifCarta(chain: Chain, rif: string): { contratto: string; tokenId: string } {
  if (chain === 'solana') return { contratto: rif, tokenId: TOKEN_ID_SOLANA };
  const [contratto, tokenId] = rif.split(':');
  if (!contratto || !tokenId) throw new RangeError('Riferimento carta EVM non valido');
  return { contratto, tokenId };
}
