/** Esportazioni CSV: elenco movimenti (F1, Pro) e formato universale di Koinly (F8, Pro). */
import type { Movimento } from './tipi.ts';
import { microAUsdc } from './importi.ts';

export function campoCsv(valore: string | number | boolean | null | undefined): string {
  if (valore === null || valore === undefined) return '';
  let testo = String(valore);
  // Neutralizza le formule nei fogli di calcolo (CSV injection).
  if (/^[=+\-@\t\r]/.test(testo) && typeof valore === 'string') testo = `'${testo}`;
  return /[",\n\r;]/.test(testo) ? `"${testo.replace(/"/g, '""')}"` : testo;
}

export function rigaCsv(campi: readonly (string | number | boolean | null | undefined)[]): string {
  return campi.map(campoCsv).join(',');
}

const NOMI_PIATTAFORMA: Record<Movimento['piattaforma'], string> = {
  collector_crypt: 'Collector Crypt',
  courtyard: 'Courtyard',
  phygitals: 'Phygitals',
  beezie: 'Beezie',
};

export function esportaMovimentiCsv(movimenti: readonly Movimento[]): string {
  const intestazione = rigaCsv(['data', 'piattaforma', 'chain', 'tipo', 'importo_usdc', 'stimato', 'wallet', 'transazione']);
  const righe = movimenti.map((m) =>
    rigaCsv([m.data, NOMI_PIATTAFORMA[m.piattaforma], m.chain, m.tipo, microAUsdc(m.importoMicro).toFixed(2), m.stimato, m.wallet, m.tx]),
  );
  return [intestazione, ...righe].join('\n') + '\n';
}

/** Data nel formato accettato da Koinly: "AAAA-MM-GG HH:mm UTC". */
export function dataKoinly(iso: string): string {
  const d = new Date(iso).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)} UTC`;
}

/**
 * Formato universale di Koinly. Acquisto pack: si invia USDC e si riceve la carta (NFT).
 * Buyback: si invia la carta e si ricevono USDC. I movimenti stimati restano fuori:
 * non sono operazioni on-chain e il commercialista li deve vedere a parte.
 */
export function esportaKoinlyCsv(movimenti: readonly Movimento[]): string {
  const intestazione = rigaCsv([
    'Date', 'Sent Amount', 'Sent Currency', 'Received Amount', 'Received Currency',
    'Fee Amount', 'Fee Currency', 'Net Worth Amount', 'Net Worth Currency', 'Label', 'Description', 'TxHash',
  ]);
  const righe: string[] = [];
  for (const m of movimenti) {
    if (m.stimato) continue;
    const usdc = microAUsdc(m.importoMicro).toFixed(2);
    const nft = m.cartaRif ? `NFT:${m.cartaRif}` : 'NFT';
    const descrizione = `${NOMI_PIATTAFORMA[m.piattaforma]} · ${m.tipo}`;
    if (m.tipo === 'acquisto_pack' || m.tipo === 'acquisto_mercato') {
      righe.push(rigaCsv([dataKoinly(m.data), usdc, 'USDC', 1, nft, '', '', '', '', '', descrizione, m.tx]));
    } else if (m.tipo === 'buyback' || m.tipo === 'vendita') {
      righe.push(rigaCsv([dataKoinly(m.data), 1, nft, usdc, 'USDC', '', '', '', '', '', descrizione, m.tx]));
    }
  }
  return [intestazione, ...righe].join('\n') + '\n';
}
