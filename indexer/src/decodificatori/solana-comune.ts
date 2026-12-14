/**
 * Lettura delle transazioni Solana in jsonParsed, comune a tutti i decodificatori Solana:
 * trasferimenti di token (USDC e NFT) con i proprietari dei conti, eventi Anchor, date.
 *
 * Indice dell'evento: le istruzioni sono numerate in ordine (primo livello seguito dalle sue
 * istruzioni interne), così ogni trasferimento ha un indice stabile tra riletture.
 * Gli eventi letti dai log "Program data:" usano un intervallo separato (da OFFSET_LOG).
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base58, base64 } from '@scure/base';
import type { IstruzioneSolana, SaldoToken, TransazioneSolana } from '../rpc/tipi-solana.ts';

export const OFFSET_LOG = 100_000;

export interface TrasferimentoToken {
  indice: number;
  mint: string;
  /** Proprietario del conto di origine (wallet), se noto. */
  da: string | null;
  /** Proprietario del conto di destinazione (wallet), se noto. */
  a: string | null;
  importo: bigint;
  decimali: number;
}

export interface EventoAnchor {
  indice: number;
  /** Programma che ha emesso l'evento. */
  programma: string;
  /** Byte dell'evento dopo il discriminatore. */
  corpo: Uint8Array;
}

const PROGRAMMI_TOKEN = new Set(['spl-token', 'spl-token-2022']);

export function chiaviConti(tx: TransazioneSolana): string[] {
  const chiavi = tx.transaction.message.accountKeys.map((k) => (typeof k === 'string' ? k : k.pubkey));
  const caricate = tx.meta?.loadedAddresses;
  // In jsonParsed le chiavi caricate dalle lookup table sono già incluse; si aggiungono solo se mancano.
  if (caricate) for (const k of [...caricate.writable, ...caricate.readonly]) if (!chiavi.includes(k)) chiavi.push(k);
  return chiavi;
}

export function dataTransazione(tx: TransazioneSolana): string {
  if (tx.blockTime === null) throw new RangeError('Transazione senza blockTime');
  return new Date(tx.blockTime * 1000).toISOString();
}

export const eRiuscita = (tx: TransazioneSolana): boolean => tx.meta !== null && tx.meta.err === null;

/** Istruzioni nell'ordine di esecuzione, con il loro indice stabile. */
export function istruzioniOrdinate(tx: TransazioneSolana): Array<{ indice: number; istruzione: IstruzioneSolana }> {
  const interne = new Map<number, IstruzioneSolana[]>();
  for (const gruppo of tx.meta?.innerInstructions ?? []) interne.set(gruppo.index, gruppo.instructions);
  const risultato: Array<{ indice: number; istruzione: IstruzioneSolana }> = [];
  let indice = 0;
  tx.transaction.message.instructions.forEach((istruzione, i) => {
    risultato.push({ indice: indice++, istruzione });
    for (const interna of interne.get(i) ?? []) risultato.push({ indice: indice++, istruzione: interna });
  });
  return risultato;
}

interface InfoConto { mint: string; owner: string | null; decimali: number }

function contiToken(tx: TransazioneSolana): Map<string, InfoConto> {
  const chiavi = chiaviConti(tx);
  const mappa = new Map<string, InfoConto>();
  const aggiungi = (s: SaldoToken) => {
    const conto = chiavi[s.accountIndex];
    if (conto && !mappa.has(conto)) mappa.set(conto, { mint: s.mint, owner: s.owner ?? null, decimali: s.uiTokenAmount.decimals });
  };
  for (const s of tx.meta?.postTokenBalances ?? []) aggiungi(s);
  for (const s of tx.meta?.preTokenBalances ?? []) aggiungi(s);
  return mappa;
}

function comeBigInt(valore: unknown): bigint | null {
  if (typeof valore !== 'string' && typeof valore !== 'number') return null;
  try {
    return BigInt(valore);
  } catch {
    return null;
  }
}

/** Trasferimenti SPL Token (transfer e transferChecked) di una transazione riuscita. */
export function trasferimentiToken(tx: TransazioneSolana): TrasferimentoToken[] {
  if (!eRiuscita(tx)) return [];
  const conti = contiToken(tx);
  const risultato: TrasferimentoToken[] = [];
  for (const { indice, istruzione } of istruzioniOrdinate(tx)) {
    if (!istruzione.program || !PROGRAMMI_TOKEN.has(istruzione.program)) continue;
    const parsed = istruzione.parsed;
    if (typeof parsed !== 'object' || !parsed.info) continue;
    if (parsed.type !== 'transfer' && parsed.type !== 'transferChecked') continue;
    const info = parsed.info;
    const origine = conti.get(String(info.source));
    const destinazione = conti.get(String(info.destination));
    const quantita = info.tokenAmount as { amount?: string; decimals?: number } | undefined;
    const mint = (info.mint as string | undefined) ?? origine?.mint ?? destinazione?.mint;
    const importo = comeBigInt(quantita?.amount ?? info.amount);
    if (!mint || importo === null) continue;
    risultato.push({
      indice,
      mint,
      da: origine?.owner ?? (typeof info.authority === 'string' ? info.authority : null),
      a: destinazione?.owner ?? null,
      importo,
      decimali: quantita?.decimals ?? origine?.decimali ?? destinazione?.decimali ?? 0,
    });
  }
  return risultato;
}

export function discriminatoreEvento(nome: string): Uint8Array {
  return sha256(utf8ToBytes(`event:${nome}`)).slice(0, 8);
}

/** Etichetta delle istruzioni di auto-invocazione usate da emit_cpi! di Anchor. */
const TAG_EVENTO_CPI = sha256(utf8ToBytes('anchor:event')).slice(0, 8).reverse();

const iniziaCon = (dati: Uint8Array, prefisso: Uint8Array) =>
  dati.length >= prefisso.length && prefisso.every((b, i) => dati[i] === b);

function decodificaSicura(decodifica: () => Uint8Array): Uint8Array | null {
  try {
    return decodifica();
  } catch {
    return null;
  }
}

/**
 * Eventi Anchor con il nome indicato emessi da uno dei programmi: sia con emit_cpi! (istruzione
 * interna del programma, dati base58 = etichetta CPI + discriminatore + corpo) sia con emit!
 * (log "Program data:" in base64 = discriminatore + corpo, attribuito al programma in esecuzione).
 */
export function eventiAnchor(tx: TransazioneSolana, programmi: readonly string[], nome: string): EventoAnchor[] {
  if (!eRiuscita(tx) || programmi.length === 0) return [];
  const disc = discriminatoreEvento(nome);
  const prefissoCpi = concatBytes(TAG_EVENTO_CPI, disc);
  const eventi: EventoAnchor[] = [];

  for (const { indice, istruzione } of istruzioniOrdinate(tx)) {
    if (!programmi.includes(istruzione.programId) || istruzione.parsed || !istruzione.data) continue;
    const dati = decodificaSicura(() => base58.decode(istruzione.data!));
    if (dati && iniziaCon(dati, prefissoCpi)) {
      eventi.push({ indice, programma: istruzione.programId, corpo: dati.slice(prefissoCpi.length) });
    }
  }

  const pila: string[] = [];
  (tx.meta?.logMessages ?? []).forEach((riga, i) => {
    const invoca = /^Program (\S+) invoke \[\d+\]$/.exec(riga);
    if (invoca) return void pila.push(invoca[1]!);
    if (/^Program \S+ (success|failed)/.test(riga)) return void pila.pop();
    const dato = /^Program data: (\S+)$/.exec(riga);
    const programma = pila.at(-1) ?? '';
    if (!dato || !programmi.includes(programma)) return;
    const dati = decodificaSicura(() => base64.decode(dato[1]!));
    if (!dati) return;
    if (iniziaCon(dati, prefissoCpi)) eventi.push({ indice: OFFSET_LOG + i, programma, corpo: dati.slice(prefissoCpi.length) });
    else if (iniziaCon(dati, disc)) eventi.push({ indice: OFFSET_LOG + i, programma, corpo: dati.slice(disc.length) });
  });
  return eventi;
}
